const fs=require('node:fs');
fs.mkdirSync('dist/nodes/KontoCsv',{recursive:true});
fs.copyFileSync('nodes/KontoCsv/kontocsv.svg','dist/nodes/KontoCsv/kontocsv.svg');
