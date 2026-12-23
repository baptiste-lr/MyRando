// Prépare les projets Android et iPhone : copie l'appli web (rando-app/) dedans et règle la version.
// Usage : npm run android   |   npm run ios
import { cpSync, rmSync, readFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

process.chdir(fileURLToPath(new URL('..', import.meta.url)));

const PROJETS = {
    android: {
        fichier: 'android/app/build.gradle',
        regler: (s, version, code) => s
            .replace(/versionCode\s+\d+/, 'versionCode ' + code)
            .replace(/versionName\s+"[^"]*"/, `versionName "${version}"`)
    },
    ios: {
        fichier: 'ios/App/App.xcodeproj/project.pbxproj',
        regler: (s, version, code) => s
            .replace(/CURRENT_PROJECT_VERSION = [^;]+;/g, `CURRENT_PROJECT_VERSION = ${code};`)
            .replace(/MARKETING_VERSION = [^;]+;/g, `MARKETING_VERSION = ${version};`)
    }
};

const plateforme = process.argv[2];
const projet = PROJETS[plateforme];
if (!projet) throw new Error('Précise la plateforme : android ou ios');

rmSync('www', { recursive: true, force: true });
cpSync('rando-app', 'www', { recursive: true });
execSync(`npx cap sync ${plateforme}`, { stdio: 'inherit' });

// La version vient d'un seul endroit : APP_VERSION dans rando-app/app.js.
// Ex. 2.6.0 -> version « 2.6.0 », code 20600 (toujours croissant, exigé pour une mise à jour).
const trouve = readFileSync('rando-app/app.js', 'utf8').match(/APP_VERSION\s*=\s*'(\d+)\.(\d+)\.(\d+)'/);
if (!trouve) throw new Error('APP_VERSION introuvable dans rando-app/app.js');
const [a, b, c] = trouve.slice(1).map(Number);
const version = `${a}.${b}.${c}`;
const code = a * 10000 + b * 100 + c;
const avant = readFileSync(projet.fichier, 'utf8');
const apres = projet.regler(avant, version, code);
if (apres !== avant) writeFileSync(projet.fichier, apres);

console.log(`\nProjet ${plateforme === 'ios' ? 'iPhone' : 'Android'} prêt : MyRando ${version} (code ${code}).`);
