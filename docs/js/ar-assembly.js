import { parts } from './assembly.js';

export function createARAssembly(overlay, actions) {
  const ui = (id) => overlay.querySelector('#' + id);
  const installed = new Set();
  let selected = null;
  let anchored = false;
  const place = ui('xr-place');
  const restart = ui('xr-restart');

  const choices = parts.map((part) => {
    const item = document.createElement('li');
    const button = document.createElement('button');
    const state = document.createElement('small');
    button.type = 'button';
    button.className = 'secondary';
    button.append(part.name, state);
    button.addEventListener('click', () => {
      selected = selected === part ? null : part;
      render();
    });
    item.append(button);
    ui('xr-parts').append(item);
    return { part, button, state };
  });

  function canInstall(part) {
    return !installed.has(part.id) && part.requires.every((id) => installed.has(id));
  }

  function render(note = '') {
    ui('xr-count').textContent = installed.size + ' из ' + parts.length + ' установлено';
    for (const { part, button, state } of choices) {
      const isInstalled = installed.has(part.id);
      const isSelected = part === selected;
      button.disabled = !canInstall(part);
      button.setAttribute('aria-pressed', String(isSelected));
      state.textContent = isInstalled ? 'Установлена' : !button.disabled
        ? (isSelected ? 'Выбрана' : '')
        : (part.step === 1 ? 'После основания' : part.step === 4 ? 'После полки и стенки' : 'После боковин');
    }
    const complete = installed.size === parts.length;
    restart.hidden = !complete;
    ui('xr-hint').textContent = complete ? 'Тумба собрана.'
      : selected ? 'Коснитесь голубого контура на модели.'
      : note || 'Выберите деталь из списка.';
    actions.render(installed, selected?.id);
  }

  function updateTarget(available, placed) {
    anchored = placed;
    ui('xr-status').textContent = placed ? 'Ручная сборка'
      : available ? 'Поверхность найдена' : 'Наведите камеру на пол или стол';
    place.disabled = !available && !placed;
    place.textContent = placed ? 'Сменить место' : 'Задать место сборки';
    ui('xr-assembly').hidden = !placed;
    ui('xr-rotation').hidden = !placed;
    if (placed) render();
  }

  function placePart(id) {
    if (!anchored || !selected || !canInstall(selected)) return;
    if (id !== selected.id) {
      ui('xr-hint').textContent = 'Мимо контура. Коснитесь голубой подсказки еще раз.';
      return;
    }
    const name = selected.name;
    installed.add(id);
    selected = null;
    render(name + ' на месте. Выберите следующую деталь.');
  }

  place.addEventListener('click', actions.place);
  ui('xr-left').addEventListener('click', () => actions.rotate(-Math.PI / 4));
  ui('xr-right').addEventListener('click', () => actions.rotate(Math.PI / 4));
  restart.addEventListener('click', () => {
    installed.clear();
    render();
  });

  for (const panel of overlay.querySelectorAll('.xr-bar, .xr-controls')) {
    panel.addEventListener('beforexrselect', (event) => event.preventDefault());
  }

  return { updateTarget, placePart };
}