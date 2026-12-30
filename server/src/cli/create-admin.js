import readline from 'node:readline/promises';
import { stdin, stdout } from 'node:process';
import { Writable } from 'node:stream';
import { defaultDbPath, openDatabase } from '../db/database.js';
import { createFirstAdmin } from '../auth/users.js';

async function main() {
  if (!stdin.isTTY || !stdout.isTTY) {
    throw new Error(
      'An interactive terminal is required. Passwords are never accepted as command-line arguments.'
    );
  }
  let muted = false;
  const output = new Writable({
    write(chunk, _encoding, done) {
      if (!muted) stdout.write(chunk);
      done();
    }
  });
  const rl = readline.createInterface({ input: stdin, output, terminal: true });
  const secret = async (prompt) => {
    stdout.write(prompt);
    muted = true;
    try {
      return await rl.question('');
    } finally {
      muted = false;
      stdout.write('\n');
    }
  };
  try {
    const username = (await rl.question('Admin username: ')).trim();
    const name = (await rl.question('Staff name: ')).trim();
    const password = await secret('Password (at least 12 characters): ');
    const confirmation = await secret('Confirm password: ');
    if (password !== confirmation) throw new Error('Passwords do not match.');
    const db = openDatabase(process.env.DB_PATH || defaultDbPath);
    try {
      const user = await createFirstAdmin(db, { username, name, password });
      stdout.write(`Administrator created: ${user.username}\n`);
    } finally {
      db.close();
    }
  } finally {
    rl.close();
  }
}

main().catch((error) => {
  console.error(error.message);
  process.exitCode = 1;
});
