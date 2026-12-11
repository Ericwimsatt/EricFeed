const sans = '"DM Sans", system-ui, sans-serif';
const serif = 'Georgia, serif';
const instrument = '"Instrument Serif", Georgia, serif';
const sfProDisplay = '"SF Pro Display", system-ui, sans-serif';

const atkinson = '"Atkinson Hyperlegible", system-ui, sans-serif';
const collectionTypes = [
  { id: 'preset', label: 'Layout default' },
  { id: 'carousel', label: 'Carousel' },
  { id: 'grid', label: 'Detailed grid' },
  { id: 'covers', label: 'Cover grid' },
];
const collectionOptions = [
  ['continue', 'Continue reading'],
  ['recent', 'Recently added'],
  ['surprise', 'Surprise me'],
  ['sources', 'Publications'],
].map(([id, label]) => ({
  id: 'collection-' + id, label, default: 'preset', section: 'Collection types', options: collectionTypes,
}));

window.homepagePresets = {
  explore: { title: 'Explore', settings: { layout: 'explore', palette: 'ivory', fonts: 'sans', details: 'compact' } },
  'reading-room': { title: 'Reading Room', settings: { layout: 'reading-room', palette: 'sage', fonts: 'book', details: 'standard' } },
  'library-index': { title: 'Library Index', settings: { layout: 'library-index', palette: 'cream', fonts: 'sans', details: 'compact' } },
  shelves: { title: 'Shelves', settings: {
    layout: 'shelves', palette: 'white', fonts: 'atkinson-dm-sans', details: 'standard',
    header: 'hide', background: 'solid',
    'collection-continue': 'carousel', 'collection-recent': 'grid',
    'collection-surprise': 'carousel', 'collection-sources': 'carousel',
  } },
  'sunday-edition': { title: 'Sunday Edition', settings: { layout: 'sunday-edition', palette: 'cream', fonts: 'edition', details: 'full' } },
};

window.chooserConfig = {
  title: 'EricFeed homepage',
  preview: 'shelves.html',
  groups: [
    {
      id: 'layout', label: 'Layout', default: 'shelves',
      options: Object.entries(window.homepagePresets).map(([id, preset]) => ({ id, label: preset.title, src: id + '.html' })),
    },
    {
      id: 'details', label: 'Article detail', default: 'compact',
      options: [
        { id: 'compact', label: 'Title & publication' },
        { id: 'standard', label: 'With bylines & dates' },
        { id: 'full', label: 'With summaries' },
      ],
    },
    ...collectionOptions,
    {
      id: 'header', label: 'EricFeed header', default: 'show', section: 'Appearance',
      options: [{ id: 'show', label: 'Show' }, { id: 'hide', label: 'Hide' }],
    },
    {
      id: 'background', label: 'Background', default: 'solid', section: 'Appearance',
      options: [
        { id: 'solid', label: 'Solid color' },
        { id: 'gradient', label: 'Gentle gradient' },
        { id: 'tree', label: 'Apple tree' },
      ],
    },
    {
      id: 'palette', label: 'Palette', default: 'ivory', section: 'Appearance',
      edit: { type: 'palette', colors: [
        { key: '--paper', label: 'Page' }, { key: '--surface', label: 'Surface' },
        { key: '--ink', label: 'Text' }, { key: '--accent', label: 'Accent' },
      ] },
      options: [
        { id: 'ivory', label: 'Ivory & indigo', vars: { '--paper': '#f8f7f3', '--surface': '#ffffff', '--ink': '#282839', '--accent': '#414a80' } },
        { id: 'sage', label: 'Sage & pine', vars: { '--paper': '#eef1e8', '--surface': '#fcfdf7', '--ink': '#202c24', '--accent': '#3d624b' } },
        { id: 'cream', label: 'Cream & oxblood', vars: { '--paper': '#f8f0df', '--surface': '#fff9ec', '--ink': '#2d211e', '--accent': '#893e39' } },
        { id: 'white', label: 'Plain white', vars: { '--paper': '#ffffff', '--surface': '#ffffff', '--ink': '#242424', '--accent': '#343434' } },
        { id: 'linen', label: 'Soft linen with shadows', vars: { '--paper': '#f7f3ed', '--surface': '#fffcf7', '--ink': '#302922', '--accent': '#785345' } },
        { id: 'lilac', label: 'Lilac & plum', vars: { '--paper': '#f3eff8', '--surface': '#fffdff', '--ink': '#302337', '--accent': '#674875' } },
        { id: 'sky', label: 'Sky & slate', vars: { '--paper': '#edf3f7', '--surface': '#f9fcfe', '--ink': '#202a37', '--accent': '#31597c' } },
      ],
    },
    {
      id: 'fonts', label: 'Typography', default: 'sans', section: 'Appearance',
      edit: { type: 'fonts', heading: '--heading', body: '--body' },
      options: [
        { id: 'atkinson', label: 'Atkinson Hyperlegible', vars: { '--heading': atkinson, '--body': atkinson } },
        { id: 'atkinson-dm-sans', label: 'Atkinson Hyperlegible / DM Sans', vars: { '--heading': atkinson, '--body': sans } },
        { id: 'sans', label: 'DM Sans', vars: { '--heading': sans, '--body': sans } },
        { id: 'book', label: 'Georgia / DM Sans', vars: { '--heading': serif, '--body': sans } },
        { id: 'edition', label: 'Instrument Serif / DM Sans', vars: { '--heading': instrument, '--body': sans } },
        { id: 'sf-pro-display', label: 'SF Pro Display Semibold / DM Sans', headingWeight: 600, vars: { '--heading': sfProDisplay, '--body': sans } },
      ],
    },
  ],
};
