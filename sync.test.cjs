const test=require('node:test')
const assert=require('node:assert/strict')
require('./storage.js')
require('./sync.js')

const profile=(months=[],goals={})=>({
  version:1,demo:false,goals,snapshots:months.map(month=>({month,items:[]}))
})
const jan='2026-01', feb='2026-02'

function fixture(data,cloud,meta={}){
  let revision=1
  globalThis.LocalPFM={
    read:async()=>({data,revision}),
    meta:async()=>meta,
    commit:async(next,expected,metadata)=>{
      if(expected!==revision) throw Error('local conflict')
      data=next
      meta=metadata
      return ++revision
    }
  }
  const remote={
    read:async()=>({data:cloud,revision:7}),
    write:async(next,expected)=>{
      assert.equal(expected,7)
      cloud=next
      return 8
    }
  }
  const run=resolve=>SyncPFM.run({userId:'A',remote,resolve})
  return {run,remote,cloud:()=>cloud,meta:()=>meta}
}

test('first merge requires consent and preserves both original profiles',async()=>{
  const a=profile([jan]), b=profile([feb])
  const f=fixture(a,b)
  await assert.rejects(f.run(()=>null),/hủy/)
  assert.deepEqual(await LocalPFM.read(),{data:a,revision:1})
  assert.deepEqual(f.cloud(),b)
  await f.run(({merged})=>merged)
  assert.deepEqual(f.cloud(),profile([jan,feb]))
  assert.deepEqual(f.meta().backup,{local:a,cloud:b})
})

test('independent deletion and addition merge without resurrecting a month',async()=>{
  const base=profile([jan])
  const f=fixture(profile(),profile([jan,feb]),{userId:'A',base})
  await f.run()
  assert.deepEqual(f.cloud(),profile([feb]))
  const before=await LocalPFM.read()
  f.remote.read=async()=>({data:f.cloud(),revision:8})
  assert.deepEqual(await f.run(),before)
})

test('edit versus deletion and concurrent goal edits require a decision',async()=>{
  const base=profile([jan],{2026:10})
  const a=profile([],{2026:20}), b=profile([jan],{2026:30})
  b.snapshots[0].items.push({id:'a',category:'cash',name:'A',value:1})
  const f=fixture(a,b,{userId:'A',base})
  await f.run(({conflicts,merged,cloud})=>{
    assert.deepEqual(conflicts,[{kind:'month',key:jan},{kind:'goal',key:'2026'}])
    assert.deepEqual(merged,a)
    return cloud
  })
  assert.deepEqual((await LocalPFM.read()).data,b)
})

test('sample data is never uploaded and other accounts are blocked',async()=>{
  const f=fixture({...profile([jan]),demo:true},null)
  await f.run()
  assert.deepEqual(f.cloud(),profile())
  await assert.rejects(SyncPFM.run({userId:'B',remote:f.remote}),/tài khoản khác/)
})

test('failed upload retains the merged changes for retry',async()=>{
  const f=fixture(profile([jan]),profile([feb]))
  const write=f.remote.write
  f.remote.write=async()=>{throw Error('offline')}
  await assert.rejects(f.run(({merged})=>merged),/offline/)
  assert.deepEqual((await LocalPFM.read()).data,profile([jan,feb]))
  assert.deepEqual(f.meta().base,profile([feb]))
  f.remote.write=write
  await f.run()
  assert.deepEqual(f.cloud(),profile([jan,feb]))
})

test('concurrent local edit prevents a stale upload',async()=>{
  const f=fixture(profile([jan]),profile([feb]))
  await assert.rejects(f.run(async({merged})=>{
    await LocalPFM.commit(profile(),1,{})
    return merged
  }),/local conflict/)
  assert.deepEqual(f.cloud(),profile([feb]))
})

test('linked demo or missing local data restores the latest cloud profile without uploading',async()=>{
  const base=profile([jan],{2026:10})
  const cloud=profile([feb],{2026:20})
  for(const current of [null,{...profile([jan]),demo:true}]){
    const f=fixture(current,cloud,{userId:'A',base,cloudRevision:6})
    f.remote.write=async()=>assert.fail('recovery must not write to the server')
    assert.deepEqual((await f.run()).data,cloud)
    assert.deepEqual((await LocalPFM.read()).data,cloud)
    assert.deepEqual(f.meta().base,cloud)
    assert.equal(f.meta().cloudRevision,7)
    assert.deepEqual(await f.run(),await LocalPFM.read())
  }
})

test('a missing server profile cannot reset a linked account',async()=>{
  const f=fixture(null,null,{userId:'A',base:profile([jan])})
  await assert.rejects(f.run(),/Không tìm thấy/)
  assert.equal(f.cloud(),null)
})

test('reject cloud rollback before merging or writing',async()=>{
  const f=fixture(profile([jan]),profile([feb]),{userId:'A',base:profile([jan]),cloudRevision:8})
  await assert.rejects(f.run(),/cũ hơn/)
  assert.equal((await LocalPFM.read()).revision,1)
  assert.deepEqual(f.cloud(),profile([feb]))
})
