// The time-of-day buttons: hold the room at morning, afternoon or evening, or let the day cycle.
const icon = inner => `<svg viewBox="0 0 24 24" aria-hidden="true">${inner}</svg>`;
const ray = angle => `<path d="M12 2.6v2.3" transform="rotate(${angle} 12 12)"/>`;
const ICONS = {
  // the sun half up, arrow rising / high sun / moon over the waterline / round and round
  morning: icon('<path d="M3 18.5h18M6.8 18.5a5.2 5.2 0 0 1 10.4 0M12 10V4.2M9.6 6.4 12 4l2.4 2.4M4.2 13.2l1.4 1M19.8 13.2l-1.4 1"/>'),
  afternoon: icon(`<circle cx="12" cy="12" r="4.3"/>${[0, 45, 90, 135, 180, 225, 270, 315].map(ray).join('')}`),
  evening: icon('<path d="M18.6 13.4A7 7 0 1 1 11 4.2a5.6 5.6 0 0 0 7.6 9.2Z"/><path d="M3 21h18"/>'),
  cycle: icon('<path d="M19.6 10.2A8 8 0 0 0 5.4 7.6M4.4 13.8a8 8 0 0 0 14.2 2.6"/><path d="M5.2 3.6v4.2h4.2M18.8 20.4v-4.2h-4.2"/>'),
};
const NAMES = {morning: 'Morning', afternoon: 'Afternoon', evening: 'Evening', cycle: 'Cycle'};

export function wireTimes(host, {onChoose, initial = 'cycle'}) {
  host.replaceChildren();
  const buttons = Object.keys(ICONS).map(mode => {
    const button = document.createElement('button');
    button.type = 'button'; button.dataset.time = mode; button.title = NAMES[mode];
    button.setAttribute('aria-label', NAMES[mode]); button.innerHTML = ICONS[mode];
    button.addEventListener('click', () => { show(mode); onChoose(mode); });
    return button;
  });
  const show = mode => { for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.time === mode)); };
  host.append(...buttons);
  show(initial);
}
