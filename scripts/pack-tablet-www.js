'use strict';

const fs = require('fs');
const path = require('path');

const root = path.join(__dirname, '..');
const dest = path.join(root, 'dist', 'tablet', 'www');

function copyFile(from, to) {
  fs.mkdirSync(path.dirname(to), { recursive: true });
  fs.copyFileSync(from, to);
}

function copyDir(from, to) {
  fs.mkdirSync(to, { recursive: true });
  for (const entry of fs.readdirSync(from, { withFileTypes: true })) {
    const src = path.join(from, entry.name);
    const out = path.join(to, entry.name);
    if (entry.isDirectory()) copyDir(src, out);
    else copyFile(src, out);
  }
}

fs.rmSync(dest, { recursive: true, force: true });
copyDir(path.join(root, 'src', 'tablet'), dest);
copyFile(path.join(root, 'src', 'renderer', 'styles.css'), path.join(dest, 'styles.css'));
copyFile(path.join(root, 'src', 'renderer', 'app.js'), path.join(dest, 'app.js'));
copyFile(path.join(root, 'src', 'renderer', 'controls.js'), path.join(dest, 'controls.js'));
copyFile(path.join(root, 'src', 'renderer', 'audio.js'), path.join(dest, 'audio.js'));
copyFile(path.join(root, 'src', 'shared', 'star-map-search.js'), path.join(dest, 'star-map-search.js'));
copyFile(path.join(root, 'src', 'shared', 'control-states.js'), path.join(dest, 'control-states.js'));
copyFile(path.join(root, 'src', 'shared', 'ship-controls-layout.js'), path.join(dest, 'ship-controls-layout.js'));
copyFile(path.join(root, 'src', 'shared', 'flight-gauges.js'), path.join(dest, 'flight-gauges.js'));
copyFile(path.join(root, 'src', 'renderer', 'fonts', 'B612-Regular.ttf'), path.join(dest, 'fonts', 'B612-Regular.ttf'));
copyFile(path.join(root, 'src', 'renderer', 'fonts', 'B612-Bold.ttf'), path.join(dest, 'fonts', 'B612-Bold.ttf'));
copyFile(path.join(root, 'src', 'shared', 'harvestables.json'), path.join(dest, 'shared', 'harvestables.json'));
copyFile(path.join(root, 'src', 'shared', 'system-catalog.json'), path.join(dest, 'shared', 'system-catalog.json'));
console.log(dest);
