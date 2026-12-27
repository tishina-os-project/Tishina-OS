/*! Създадено от Георги Пенчев / Created by Georgi Penchev */
try {
  let theme = localStorage.getItem('tishina-theme');
  if (theme !== 'classic' && theme !== 'obsidian') {
    theme = matchMedia('(prefers-color-scheme: dark)').matches ? 'obsidian' : 'classic';
  }
  document.documentElement.dataset.theme = theme;
} catch (error) {
  console.warn('Could not load the theme preference.', error);
  document.documentElement.dataset.theme = 'classic';
}
