// Genera la tabla de rutas de docs/INTERFAZ.md (sección 4): node scripts/tabla-rutas.js
import fs from 'node:fs';
const src = fs.readFileSync('src/interfaces/http/http-server.js','utf8');
const re = /\{\s*method:\s*'(\w+)',\s*path:\s*'([^']+)'[^}]*?operation_type:\s*'([^']+)'/g;
const routes=[]; let m;
while((m=re.exec(src))) routes.push({method:m[1],path:m[2],op:m[3]});
const files=fs.readdirSync('public/js/views').filter(f=>f.endsWith('.js'));
const byView={};
const other=fs.readdirSync('public/js').filter(f=>f.endsWith('.js')).map(f=>['js/'+f,fs.readFileSync('public/js/'+f,'utf8')]);
const all=[...files.map(f=>[f,fs.readFileSync('public/js/views/'+f,'utf8')]),...other];
const groups={};
for(const r of routes){
  const base=r.path.split('/:')[0];
  const users=all.filter(([f,t])=>t.includes(base)).map(([f])=>f.replace('-view.js','').replace('.js',''));
  const key=users.length?users.join(', '):'(sin pantalla)';
  const area=r.path.split('/')[2];
  (groups[area] ??= []).push(`| \`${r.method}\` | \`${r.path}\` | \`${r.op}\` | ${key} |`);
}
for(const a of Object.keys(groups).sort()){console.log(`\n### ${a}\n\n| Método | Ruta | Operación | Pantalla que la usa |\n|---|---|---|---|\n${groups[a].join('\n')}`);}
console.error('total', routes.length);
