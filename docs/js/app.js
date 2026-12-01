import { parts, steps } from './assembly.js';

const byId = (id) => document.getElementById(id);
const list = byId('steps');
const dialog = byId('parts-dialog');
const progress = byId('progress');
const overlay = byId('xr-overlay');
const arButton = byId('ar-button');
const arStatus = byId('ar-status');
const prev = byId('prev');
const next = byId('next');
const xrPrev = byId('xr-prev');
const xrNext = byId('xr-next');
const xrPlace = byId('xr-place');
let index = 0;
let viewer;
let arBusy = false;
let supportCheck;
const done = {
  title: 'Тумба собрана',
  description: 'Проверьте устойчивость корпуса и осмотрите все соединения.',
  parts: 'Все панели установлены',
};

const buttons = steps.map((step, position) => {
  const li = document.createElement('li');
  const button = document.createElement('button');
  const number = document.createElement('span');
  number.className = 'step-number';
  number.textContent = String(position + 1);
  button.type = 'button';
  button.append(number, document.createTextNode(step.label));
  button.addEventListener('click', () => go(position));
  li.append(button);
  list.append(li);
  return button;
});

const formatMillimeters = (dimension) => Math.round(dimension * 1000);
for (const part of parts) {
  const li = document.createElement('li');
  li.textContent = part.name + ' · ' + part.size.map(formatMillimeters).join(' × ') + ' мм';
  byId('parts-list').append(li);
}
byId('parts-button').addEventListener('click', () => dialog.showModal());

function go(position) {
  index = Math.max(0, Math.min(steps.length, position));
  const finished = index === steps.length;
  const step = finished ? done : steps[index];
  const percent = Math.round(index / steps.length * 100);
  byId('counter').textContent = finished ? 'Сборка завершена' : 'Шаг ' + (index + 1) + ' из ' + steps.length;
  byId('percent').textContent = percent + '%';
  progress.setAttribute('aria-valuenow', index);
  progress.firstElementChild.style.width = percent + '%';
  buttons.forEach((button, position) => {
    if (position === index) button.setAttribute('aria-current', 'step');
    else button.removeAttribute('aria-current');
    button.firstElementChild.textContent = position < index ? '✓' : String(position + 1);
  });
  byId('step-title').textContent = step.title;
  byId('step-description').textContent = step.description;
  byId('step-parts').textContent = step.parts;
  byId('xr-title').textContent = step.title;
  byId('xr-description').textContent = step.description;
  prev.disabled = xrPrev.disabled = index === 0;
  next.textContent = finished ? 'Начать заново' : index === steps.length - 1 ? 'Завершить сборку' : 'Следующий шаг';
  xrNext.textContent = finished ? 'Заново' : index === steps.length - 1 ? 'Завершить' : 'Далее';
  byId('canvas-host').setAttribute('aria-label', 'Модель тумбы. ' + step.title);
  viewer?.show(index);
}

function moveForward() {
  go(index === steps.length ? 0 : index + 1);
}
prev.addEventListener('click', () => go(index - 1));
xrPrev.addEventListener('click', () => go(index - 1));
next.addEventListener('click', moveForward);
xrNext.addEventListener('click', moveForward);
byId('reset-view').addEventListener('click', () => viewer?.reset());

function message(text) {
  arStatus.textContent = text;
  arStatus.hidden = !text;
}

function updateTarget(available, placed) {
  byId('xr-status').textContent = placed ? 'Тумба размещена' : available ? 'Поверхность найдена' : 'Наведите камеру на пол или стол';
  xrPlace.disabled = !available && !placed;
  xrPlace.textContent = placed ? 'Переставить' : 'Поставить';
}

function onEnd() {
  const wasOpen = !overlay.hidden;
  overlay.hidden = true;
  if (wasOpen && !arBusy) arButton.focus();
}

async function setupViewer() {
  try {
    const { createViewer } = await import('./viewer.js');
    viewer = createViewer(byId('canvas-host'), { onTarget: updateTarget, onEnd });
    viewer.show(index);
  } catch {
    byId('viewer-error').hidden = false;
    byId('viewer-tip').hidden = true;
    byId('reset-view').disabled = true;
  }
}
arButton.disabled = true;
go(0);
setupViewer().finally(() => {
  arButton.disabled = false;
  supportCheck = navigator.xr?.isSessionSupported('immersive-ar').catch(() => false) ?? false;
  Promise.resolve(supportCheck).then((supported) => { supportCheck = supported; });
});

arButton.addEventListener('click', async () => {
  if (arBusy) return;
  if (!isSecureContext) return message('Для AR откройте страницу по HTTPS.');
  if (!viewer) return message('Для AR нужен браузер с поддержкой WebGL 2.');
  if (!navigator.xr || supportCheck === false) {
    return message('AR недоступна на этом устройстве. Для просмотра используйте 3D-модель или откройте страницу в браузере с поддержкой WebXR.');
  }
  arBusy = true;
  arButton.disabled = true;
  message('');
  overlay.hidden = false;
  updateTarget(false, false);
  try {
    if (await viewer.enter(overlay)) byId('xr-close').focus();
  } catch (error) {
    overlay.hidden = true;
    message(error.name === 'NotAllowedError' || error.name === 'SecurityError'
      ? 'Разрешите запуск AR в браузере или продолжайте сборку в 3D.'
      : 'Не удалось запустить AR. Нужна поддержка WebXR, поиска поверхности и экранных элементов управления.');
  } finally {
    arBusy = false;
    arButton.disabled = false;
    if (overlay.hidden) arButton.focus();
  }
});
xrPlace.addEventListener('click', () => viewer?.place());
byId('xr-close').addEventListener('click', async () => {
  try {
    await viewer?.exit();
  } catch {
    byId('xr-status').textContent = 'Для выхода воспользуйтесь системной кнопкой браузера.';
  }
});