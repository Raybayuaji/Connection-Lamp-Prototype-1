type Child = Node | string;
export function el<K extends keyof HTMLElementTagNameMap>(tag: K, props: Record<string, unknown> = {}, ...kids: Child[]) {
  const e = Object.assign(document.createElement(tag), props);
  e.append(...kids);
  return e;
}

export const heading = (t: string) => el('h2', {}, t);
export const hint = (t: string) => el('p', { className: 'hint' }, t);

export function quiet(label: string, onclick: () => void) {
  return el('button', { type: 'button', className: 'quiet', onclick }, label);
}

export function num(label: string, unit: string, value: number, step: number, set: (v: number) => void) {
  const input = el('input', { type: 'number', step: String(step), min: '0', inputMode: 'decimal', value: String(value) });
  input.oninput = () => {
    input.setAttribute('aria-invalid', String(input.value === ''));
    set(input.valueAsNumber);
  };
  return el('label', { className: 'num' }, label, el('span', {}, input, el('b', {}, unit)));
}

export function slide(label: string, value: number, min: number, max: number, step: number, show: (v: number) => string, set: (v: number) => void) {
  const out = el('output', {}, show(value));
  const input = el('input', { type: 'range', min: String(min), max: String(max), step: String(step) });
  input.value = String(value);
  input.oninput = () => {
    out.textContent = show(input.valueAsNumber);
    set(input.valueAsNumber);
  };
  return el('label', { className: 'slide' }, label, input, out);
}

export function check(label: string, value: boolean, set: (v: boolean) => void) {
  const input = el('input', { type: 'checkbox', checked: value });
  input.onchange = () => set(input.checked);
  return el('label', { className: 'check' }, input, label);
}

export function choice<T extends string>(name: string, title: string, options: { id: T; label: string; art: string }[], value: T, set: (v: T) => void) {
  const f = el('fieldset', { className: 'choice' });
  f.setAttribute('aria-label', title);
  for (const o of options) {
    const input = el('input', { type: 'radio', name, checked: o.id === value });
    input.onchange = () => set(o.id);
    const l = el('label', {}, input);
    l.insertAdjacentHTML('beforeend', `<svg viewBox="0 0 46 40" aria-hidden="true">${o.art}</svg>${o.label}`);
    f.append(l);
  }
  return f;
}
