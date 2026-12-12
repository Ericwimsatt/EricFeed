type HamburgerMenuButtonProps = {
  label: string;
  target: string;
};

export function HamburgerMenuButton({ label, target }: HamburgerMenuButtonProps) @{
  <button type="button" class="app-button menu-toggle" aria-label={label} popovertarget={target}>
    <svg width="26" height="20" viewBox="0 0 26 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">
      <path d="M2 5h12M2 10h12M2 15h12M18 9l3 3 3-3" />
    </svg>
  </button>
}
