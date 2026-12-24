import { randomBytes } from 'node:crypto';
import { readFile, writeFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';

const projectDirectory = dirname(dirname(fileURLToPath(import.meta.url)));
const settingsPath = join(projectDirectory, 'searxng', 'settings.yml');
const runtimeSettingsPath = join(projectDirectory, 'searxng', 'settings.runtime.yml');
const placeholder = 'secret_key: "__TISHINA_RUNTIME_SECRET__"';

const settings = await readFile(settingsPath, 'utf8');
if (!settings.includes(placeholder)) {
  throw new Error('The SearXNG runtime-secret placeholder is missing from settings.yml.');
}

let existingSettings;
try {
  existingSettings = await readFile(runtimeSettingsPath, 'utf8');
} catch (error) {
  if (error.code !== 'ENOENT') throw error;
}

if (existingSettings && /^  secret_key: "[0-9a-f]{64}"$/m.test(existingSettings)) {
  console.log('Using the existing local SearXNG secret.');
} else {
  const secret = randomBytes(32).toString('hex');
  const runtimeSettings = settings.replace(placeholder, `secret_key: "${secret}"`);
  await writeFile(runtimeSettingsPath, runtimeSettings, { encoding: 'utf8', mode: 0o600 });
  console.log('Generated a local SearXNG secret in the ignored runtime settings file.');
}
