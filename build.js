// Baut dist/WeaponModder.html (eine Datei, alles inline) und dist/WeaponModder.exe.
// Aufruf: node build.js   (braucht Node und Go)
const fs = require('fs');
const path = require('path');
const { execFileSync } = require('child_process');

const root = __dirname;
const dist = path.join(root, 'dist');
fs.mkdirSync(dist, { recursive: true });

const html = fs.readFileSync(path.join(root, 'index.html'), 'utf8');
const core = fs.readFileSync(path.join(root, 'builder.js'), 'utf8');
const tag = '<script src="builder.js"></script>';
if (!html.includes(tag)) throw new Error('Script-Tag für builder.js nicht gefunden');
if (core.includes('</script')) throw new Error('builder.js enthält </script');
const single = html.replace(tag, () => '<script>\n' + core + '\n</script>');
const htmlOut = path.join(dist, 'WeaponModder.html');
fs.writeFileSync(htmlOut, single);
console.log('HTML:', htmlOut, (single.length / 1024).toFixed(0) + ' KB');

// Go-App mit eingebetteter HTML bauen (WebView2-Fenster)
const app = path.join(root, 'app');
fs.copyFileSync(htmlOut, path.join(app, 'WeaponModder.html'));
const exeOut = path.join(dist, 'WeaponModder.exe');
execFileSync('go', ['build', '-trimpath', '-ldflags', '-s -w -H windowsgui', '-o', exeOut, '.'], { cwd: app, stdio: 'inherit' });
console.log('EXE: ', exeOut, (fs.statSync(exeOut).size / 1024 / 1024).toFixed(1) + ' MB');
