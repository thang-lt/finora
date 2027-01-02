// Explicit, read-only import. Never create a database or delete originals.
(() => {
  const tr=(vi,en)=>FinoraLocale.language==='en'?en:vi
  const codec=StoragePFM
  async function get(key){
    const db=await new Promise((resolve,reject)=>{
      const request=indexedDB.open('finora')
      request.onupgradeneeded=()=>request.transaction.abort()
      request.onerror=()=>request.error.name==='AbortError'?resolve(null):reject(request.error)
      request.onsuccess=()=>resolve(request.result)
    })
    if(!db)return
    try{
      return await new Promise((resolve,reject)=>{
        const read=db.transaction('profile','readonly').objectStore('profile').get(key)
        read.onsuccess=()=>resolve(read.result)
        read.onerror=()=>reject(read.error)
      })
    }finally{db.close()}
  }

  async function list(userId){
    const options=[]
    const guest=await get('current')
    const device='local-only:device'
    const header=await get('device-header')
    for(const id of [userId,header&&device].filter(Boolean)){
      const slot='account:'+id
      const row=await get(slot) || (guest?.meta?.userId===id?guest:null)
      if(!row)continue
      const label=id===device?tr('Thiết bị có khóa','Locked device'):tr('Bản tài khoản cũ','Old account copy')
      options.push({label,async read(){
        if(!row.sealed)return codec.fromJSON(row.raw)
        const box=id===device?await VaultUI.legacyKey(id,header):VaultPFM.box(id)
        if(!box)return null
        const index=await box.open(row.sealed,row.annual===2?'annual:'+slot:slot)
        if(index.annual!==2)return codec.fromJSON(index.raw)
        const parts={}
        for(const [year,key] of Object.entries(index.row.raw||{})){
          if(!key.startsWith('year:'+slot+':'+year+':'))throw Error(label)
          parts[year]=await box.open(await get(key),key)
        }
        return codec.joinYears(parts)
      }})
    }
    if(!guest?.meta?.userId&&guest?.raw)options.push({label:tr('Hồ sơ khách cũ','Old guest profile'),read:()=>codec.fromJSON(guest.raw)})
    const file=localStorage.getItem(codec.key)
    if(file&&file!==guest?.raw)options.push({label:tr('Bản lưu HTML cũ','Old HTML save'),read:()=>codec.fromJSON(file)})
    return options
  }
  globalThis.LegacyPFM={list}
})()
