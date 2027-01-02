// Compatibility entry point. The application always needs its SQLite API.
const {spawn} = require('node:child_process')
const child = spawn(process.execPath, ['--env-file-if-exists=.env','server.mjs'], {
  cwd:__dirname, stdio:'inherit', windowsHide:true,
  env:{...process.env,HOST:process.env.HOST||'127.0.0.1',PORT:process.argv[2]||process.env.PORT||'4173'}
})
child.on('exit',code=>{process.exitCode=code??1})
for(const signal of ['SIGINT','SIGTERM'])process.on(signal,()=>child.kill(signal))
