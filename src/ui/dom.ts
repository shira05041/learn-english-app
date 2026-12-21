type Child = Node | string | null | undefined | false;
type Props = Record<string, string | boolean | EventListener | undefined>;

/** Creates an element. Functions become event listeners (`onclick`), everything else an attribute. */
export function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  props: Props = {},
  ...children: Child[]
): HTMLElementTagNameMap[K] {
  const element = document.createElement(tag);
  for (const [name, value] of Object.entries(props)) {
    if (typeof value === 'function') element.addEventListener(name.slice(2), value);
    else if (value === true) element.setAttribute(name, '');
    else if (typeof value === 'string') element.setAttribute(name, value);
  }
  element.append(...children.filter((child): child is Node | string => Boolean(child)));
  return element;
}

/** English text inside the Hebrew page. */
export function english(text: string, className = ''): HTMLSpanElement {
  return h('span', { lang: 'en', dir: 'ltr', class: className }, text);
}

export function speakerButton(label: string, onclick: () => void, disabled = false): HTMLButtonElement {
  return h('button', { type: 'button', class: 'round speaker', 'aria-label': label, title: label, disabled, onclick }, '🔊');
}

export function starRow(stars: number): HTMLElement {
  return h(
    'span',
    { class: 'stars', role: 'img', 'aria-label': `${stars} מתוך 3 כוכבים` },
    ...[1, 2, 3].map((n) => h('span', { class: n <= stars ? 'star on' : 'star' }, '★')),
  );
}
