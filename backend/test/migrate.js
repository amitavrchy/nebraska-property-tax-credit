const { execFileSync } = require('child_process');
module.exports = async () => {
  require('./env.js');
  execFileSync('node_modules/.bin/prisma', ['migrate', 'deploy'], { stdio: 'pipe', env: process.env });
};
