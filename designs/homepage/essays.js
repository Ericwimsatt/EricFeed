// Publisher titles, bylines, and covers. Saved dates, minutes, and progress are preview data.
const demoDate = Date.UTC(2026, 11, 10);
const day = 24 * 60 * 60 * 1000;
const publications = {
  emergence: { name: 'Emergence Magazine', label: 'Emergence', initials: 'Em' },
  aeon: { name: 'Aeon', label: 'Aeon', initials: 'Ae' },
  pdr: { name: 'The Public Domain Review', label: 'Public Domain Review', initials: 'Pd' },
};

const essays = [
  {
    id: 'ancient', title: 'Ancient Green', author: 'Robin Wall Kimmerer', source: 'emergence',
    url: 'https://emergencemagazine.org/essay/ancient-green/',
    summary: 'What mosses, among the earliest plants to live on land, can teach us about enduring a changing climate.',
    minutes: 18, progress: 64, daysAgo: 9, opened: 0,
  },
  {
    id: 'attention', title: 'The art of attention', author: 'Sven Birkerts', source: 'aeon',
    url: 'https://aeon.co/essays/paying-close-attention-is-an-art-and-an-act-of-the-spirit',
    summary: 'A stationary bike and a familiar view give Birkerts a new way to think about what it means to pay attention.',
    minutes: 20, progress: 28, daysAgo: 8, opened: 1,
  },
  {
    id: 'atkins', title: 'Rhapsodies in Blue: Anna Atkins’ Cyanotypes', author: 'Paige Hirschey', source: 'pdr',
    url: 'https://publicdomainreview.org/essay/anna-atkins-cyanotypes/',
    summary: 'The delicate silhouettes of British algae made by a botanist working at the dawn of photography.',
    minutes: 15, progress: 0, daysAgo: 0,
  },
  {
    id: 'earth', title: 'Becoming Earth', author: 'Robin Wall Kimmerer', source: 'emergence',
    url: 'https://emergencemagazine.org/essay/becoming-earth/',
    summary: 'Among fallen cedars in an Oregon forest, Kimmerer considers the lives that begin when a tree dies.',
    minutes: 14, progress: 0, daysAgo: 1,
  },
  {
    id: 'screens', title: 'Books and screens', author: 'Carlo Iacono', source: 'aeon',
    url: 'https://aeon.co/essays/what-we-think-is-a-decline-in-literacy-is-a-design-problem',
    summary: 'A librarian asks which features of books, screens, and public spaces help us read with sustained attention.',
    minutes: 15, progress: 0, daysAgo: 2,
  },
  {
    id: 'serpent', title: 'Olaus Magnus’ Sea Serpent', author: 'Joseph Nigg', source: 'pdr',
    url: 'https://publicdomainreview.org/essay/olaus-magnus-sea-serpent/',
    summary: 'How a creature on a sixteenth-century map of Scandinavia shaped centuries of sea-serpent lore.',
    minutes: 13, progress: 0, daysAgo: 5,
  },
  {
    id: 'serviceberry', title: 'The Serviceberry', author: 'Robin Wall Kimmerer', source: 'emergence',
    url: 'https://emergencemagazine.org/essay/the-serviceberry/',
    summary: 'A visit to a berry orchard prompts Kimmerer to consider how a gift economy might work.',
    minutes: 22, progress: 0, daysAgo: 7,
  },
  {
    id: 'wayfinding', title: 'We are wayfinders', author: 'Michael Bond', source: 'aeon',
    url: 'https://aeon.co/essays/why-are-we-losing-the-wayfinding-skills-of-our-ancestors',
    summary: 'How humans learned to find their way and what might happen to that skill in the age of GPS.',
    minutes: 16, progress: 0, daysAgo: 10,
  },
  {
    id: 'proust', title: 'Proust’s Pinks', author: 'Christopher Prendergast', source: 'pdr',
    url: 'https://publicdomainreview.org/essay/prousts-pinks/',
    summary: 'A close look at how the meaning of pink changes across Proust’s seven-volume novel.',
    minutes: 14, progress: 0, daysAgo: 11,
  },
  {
    id: 'dust', title: 'The Dust That Measures All Our Time', author: 'Steven Connor', source: 'pdr',
    url: 'https://publicdomainreview.org/essay/the-dust-that-measures-all-our-time/',
    summary: 'From rippled dunes to the Sandman, an exploration of what sand does in the world and in the imagination.',
    minutes: 18, progress: 0, daysAgo: 12,
  },
].map(essay => ({ ...essay, savedAt: demoDate - essay.daysAgo * day }));
