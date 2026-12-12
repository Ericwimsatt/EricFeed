const root = document.documentElement;
const trigger = document.querySelector('.menu-toggle');
const menu = document.getElementById('library-menu');

function paintMenuIcon() {
  const variant = root.dataset.menuIcon;
  trigger.replaceChildren(window.makeMenuMark(variant));
}

paintMenuIcon();
new MutationObserver(paintMenuIcon).observe(root, {
  attributes: true,
  attributeFilter: ['data-menu-icon'],
});
menu.addEventListener('toggle', event => {
  trigger.setAttribute('aria-expanded', String(event.newState === 'open'));
});
