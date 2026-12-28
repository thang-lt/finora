const http = require('node:http')
const fs = require('node:fs')
const path = require('node:path')
const port = Number(process.argv[2] || 4173)
const types = { html:'text/html', css:'text/css', js:'text/javascript' }
http.createServer((req,res)=>{
  const file = req.url.split('?')[0].slice(1) || 'index.html'
  if (!/^[a-zA-Z0-9_-]+\.(html|css|js)$/.test(file)) return res.writeHead(404).end()
  fs.readFile(path.join(__dirname,file),(error,bytes)=>{
    if(error) return res.writeHead(404).end()
    res.writeHead(200,{'Content-Type':types[file.split('.')[1]]+'; charset=utf-8','Cache-Control':'no-store'})
    res.end(bytes)
  })
}).listen(port,'127.0.0.1',()=>console.log('Finora http://127.0.0.1:'+port))
