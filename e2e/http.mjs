import http from 'node:http'
import {duplexPair} from 'node:stream'

// Exercise Node's HTTP parser and the actual server without binding a TCP port.
export function requestTo(server, origin) {
  return (path, {method='GET', headers, body}={}) => new Promise((resolve,reject)=>{
    const req=http.request(new URL(path,origin), {
      method, headers,
      createConnection(){
        const [client,peer]=duplexPair()
        server.emit('connection',peer)
        return client
      }
    }, res=>{
      const chunks=[]
      res.on('data',chunk=>chunks.push(chunk))
      res.on('error',reject)
      res.on('end',()=>resolve(new Response(Buffer.concat(chunks),{
        status:res.statusCode,headers:res.headers
      })))
    })
    req.on('error',reject)
    req.end(body)
  })
}
