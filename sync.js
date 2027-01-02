// Compare each month and goal with the last state acknowledged by both sides.
(() => {
  'use strict'
  const {t} = globalThis.FinoraLocale ?? require('./locale.js')
  const empty = () => ({version:1,demo:false,goals:{},snapshots:[]})
  const personal = data => data && !data.demo
  const populated = data => data.snapshots.length || Object.keys(data.goals).length
  const equal = (a,b) => JSON.stringify(a)===JSON.stringify(b)

  function merge(base,local,cloud) {
    const conflicts=[]
    const merged=empty()
    for(const kind of ['month','goal']){
      const records=data=>kind==='month'
        ? new Map(data.snapshots.map(snapshot=>[snapshot.month,snapshot]))
        : new Map(Object.entries(data.goals))
      const original=records(base), mine=records(local), theirs=records(cloud)
      const keys=new Set([...original.keys(),...mine.keys(),...theirs.keys()])
      for(const key of Array.from(keys).sort()){
        const before=original.get(key), left=mine.get(key), right=theirs.get(key)
        let value=left
        if(equal(left,before)) value=right
        else if(!equal(right,before) && !equal(left,right)) conflicts.push({kind,key})
        // A missing month represents a deletion, an empty month is a real record.
        if(value===undefined) continue
        if(kind==='month') merged.snapshots.push(value)
        else merged.goals[key]=value
      }
    }
    return {merged,conflicts}
  }

  async function run({userId,remote,resolve}) {
    if(!userId) throw new Error(t("Cần đăng nhập lại để đồng bộ."))
    const db=globalThis.LocalPFM
    const {validate}=globalThis.StoragePFM
    const current=await db.read()
    const meta=await db.meta()
    if(meta.userId && meta.userId!==userId)
      throw new Error(t("Dữ liệu trên máy đã liên kết với tài khoản khác."))

    const server=await remote.read()
    if(meta.cloudRevision>server.revision)
      throw new Error(t("Phiên bản trên máy chủ cũ hơn lần đồng bộ cuối. Đã dừng đồng bộ."))
    if(server.data?.demo) throw new Error(t("Không thể đồng bộ dữ liệu mẫu."))
    if(meta.base && !server.data)
      throw new Error(t("Không tìm thấy hồ sơ đã đồng bộ. Hãy kiểm tra tài khoản trước khi tiếp tục."))
    const cloud=server.data?validate(server.data):empty()
    const base=meta.base?validate(meta.base):empty()
    // A missing or demo profile has no personal edits. An explicitly saved
    // empty personal profile, however, can contain intentional deletions.
    const local=personal(current.data)?validate(current.data):base
    const {merged,conflicts}=merge(base,local,cloud)
    const preview=conflicts.length || (!meta.base && populated(local) && populated(cloud) && !equal(local,cloud))
    const choice=preview ? await resolve({local,cloud,merged,conflicts}) : merged
    if(!choice) throw new Error(t("Đã hủy hợp nhất dữ liệu."))
    const data=validate(choice)
    if(data.demo) throw new Error(t("Không thể đồng bộ dữ liệu mẫu."))

    // Persist the merge and its rollback point together before uploading.
    // Compare retries with the cloud state the user has just reviewed.
    let revision=current.revision
    const next={...meta,userId}
    if(preview) next.backup={local,cloud}
    let cloudRevision=server.revision
    if(server.legacy || !server.data || !equal(data,cloud)){
      if(server.data) Object.assign(next,{base:cloud,cloudRevision})
      revision=await db.commit(data,revision,next,server.data)
      cloudRevision=await remote.write(data,server.revision)
    }else if(equal(data,current.data) && equal(data,meta.base) && cloudRevision===meta.cloudRevision){
      return {data,revision}
    }
    revision=await db.commit(data,revision,{...next,base:data,cloudRevision})
    return {data,revision}
  }

  globalThis.SyncPFM=Object.freeze({run,merge})
})()
