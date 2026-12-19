// All iterations of the model. index.html shows one of them: ?it=N, or the latest without it.
// `model` is the AI model that made the iteration; an empty string shows "не указана".
const ITERATIONS = [
  { title: 'силуэт кузова', model: 'Sonnet 5.5, средние усилия' },
  { title: 'окна, швы и колёса', model: 'Sonnet 5.5, средние усилия' },
  { title: 'передок', model: 'Sonnet 5.5, средние усилия' },
  { title: 'метки, арки колёс', model: 'Sonnet 5.5, средние усилия' },
  { title: 'шины и диски', model: 'Sonnet 5.5, средние усилия' },
  { title: 'реалистичные шины', model: 'DeepSeek, максимальные усилия' },
  { title: 'светлое помещение', model: 'Sonnet 5.5, средние усилия' },
  { title: 'тормозной диск в колесе', model: 'Opus 5.5, средние усилия' },
  { title: 'тормоза в реальных размерах', model: 'Opus 5.5, средние усилия' },
  { title: 'спицы в пропорциях фото', model: 'Opus 5.5, средние усилия' },
  { title: 'выпуклый диск, спицы на ободе', model: 'Opus 5.5, средние усилия' },
  { title: 'диск по фото на машине', model: 'Opus 5.5, средние усилия' },
  { title: 'лак и металлик на диске', model: 'Opus 5.5, средние усилия' },
  { title: 'подкладка арки в кузове, задние брызговики', model: 'Sonnet 5.5, средние усилия' },
  { title: 'решётка радиатора по фото', model: 'Opus 5.5, средние усилия' },
  { title: 'нижний воздухозаборник по фото', model: 'Opus 5.5, средние усилия' },
  { title: 'изгиб нижнего края губы по фото', model: 'Opus 5.5, средние усилия' },
  { title: 'бутылочно-зелёная слюда под лаком', model: 'Opus 5.5, средние усилия' },
  { title: 'бампер без чёрных шнуров', model: 'Opus 5.5, низкие усилия' },
  { title: 'зазоры вокруг капота', model: 'Opus 5.5, низкие усилия' },
  { title: 'поворотник с оранжевым блоком под стеклом, фары без синего', model: 'Opus 5.5, низкие усилия' },
  { title: 'фонари в бампере: прозрачное стекло, белый отражатель и оранжевый блок', model: 'Opus 5.5, низкие усилия' },
  { title: 'оранжевый в фонаре бампера растекается, если смотреть прямо', model: 'Opus 5.5, низкие усилия' },
  { title: 'прямой нос: фары и решётка стоят на бампере встык', model: 'Opus 5.5, низкие усилия' },
  { title: 'гладкая крыша и лобовое стекло без полос', model: 'Opus 5.5, низкие усилия' },
  { title: 'швы дверей — тёмные щели, как у капота, без выпуклых трубок', model: 'Opus 5.5, низкие усилия' },
  { title: 'без продольной полосы на дверях', model: 'Opus 5.5, низкие усилия' },
  { title: 'плавные хромовые рамки окон и ровная передняя стойка', model: 'Opus 5.5, низкие усилия' },
  { title: 'боковые зеркала по фотографиям', model: 'GPT-6.3 Astra, средние усилия' },
  { title: 'задние фонари и стоп-сигнал спойлера', model: 'GPT-6.3 Astra, средние усилия' },
  { title: 'задний бампер и ниша номера', model: 'GPT-6' },
  { title: 'нижняя кромка заднего бампера на 5 см ниже', model: 'GPT-6' },
  { title: 'спойлер с плавными краями на крышке багажника', model: 'GPT-6' },
  { title: 'задние фонари заподлицо и рельеф крыла до арки', model: 'GPT-6' },
  { title: 'пропорции крышки багажника и задних фонарей', model: 'GPT-6' },
  { title: 'эмблема TOURER S на крышке багажника', model: 'GPT-6' },
  { title: 'хромированные эмблемы на багажнике и дисках', model: 'GPT-6' },
  { title: 'утопленные дверные ручки в цвет кузова', model: 'GPT-6' },
  { title: 'гладкие боковины и крылья с продольным ребром', model: 'GPT-6' },
  { title: 'заднее стекло и стык с крышкой багажника', model: 'GPT-6' },
  { title: 'зазоры по контуру крышки багажника', model: 'GPT-6' },
  { title: 'ровный задний угол и низкий фонарь', model: 'DeepSeek V4.1 Flash' },
  { title: 'пропорции заднего фонаря по боковому фото', model: 'DeepSeek V4.1 Flash' },
  { title: 'непрерывные блики на стыке бампера и крыла', model: 'DeepSeek V4.1 Flash' },
  { title: 'плавный поворот заднего фонаря на угол крыла', model: 'DeepSeek V4.1 Flash' },
  { title: 'плавный обвод заднего фонаря вокруг угла без сгиба', model: 'DeepSeek V4.1 Flash' },
  { title: 'пологий наклон верхней кромки заднего фонаря', model: 'DeepSeek V4.1 Flash' },
  { title: 'три линии на заднем крыле и бампере по фото', model: 'DeepSeek V4.1 Flash' },
  { title: 'швы дверей по контурам бокового фото', model: 'DeepSeek V4.1 Flash' },
  { title: 'белая ночь и выбор цвета', model: 'DeepSeek V4.1 Flash' },
  { title: 'белая ночь ближе к фото', model: 'DeepSeek V4.1 Flash' },
  { title: 'жемчужная краска играет бликами', model: 'DeepSeek V4.1 Flash' },
  { title: 'крыло над фарой без вмятины', model: 'Opus 5.5, низкие усилия' },
  { title: 'угол за задним колесом без вмятин', model: 'Opus 5.5, низкие усилия' },
  { title: 'мягкий заводской лак', model: 'Opus 5.5, низкие усилия' },
  { title: 'фотостудия: циклорама, световые панели и софтбоксы', model: 'Opus 5.5, низкие усилия' },
  { title: 'большое заднее стекло и подвеска под задним бампером', model: 'Opus 5.5, низкие усилия' },
];

// Runs before main.js (a module runs after the page is parsed), so main.js reads the
// iteration from body[data-iteration] as before.
(() => {
  const latest = ITERATIONS.length;
  const asked = Number(new URLSearchParams(location.search).get('it'));
  const n = Number.isInteger(asked) && asked >= 1 && asked <= latest ? asked : latest;
  const { title, model } = ITERATIONS[n - 1];
  document.body.dataset.iteration = n;
  document.body.toggleAttribute('data-light', n >= 7);   // iteration 7 moved the car into a light room
  document.body.toggleAttribute('data-paint-list', n >= 50);   // iteration 50 added the body colour list
  document.title = `Cresta JZX90 — итерация ${n}: ${title}`;

  document.getElementById('it-number').textContent = `Итерация ${n} из ${latest}`;
  document.getElementById('it-title').textContent = title;
  const modelLabel = document.getElementById('it-model');
  modelLabel.textContent = model || 'не указана';
  modelLabel.classList.toggle('unknown', !model);

  // Another iteration loads the same page with its number and keeps the camera from the address.
  const pick = document.getElementById('it-pick');
  pick.replaceChildren(...ITERATIONS.map((it, i) => new Option(`${i + 1}. ${it.title}${it.model ? ` — ${it.model}` : ''}`, i + 1, false, i + 1 === n)).reverse());
  pick.addEventListener('change', () => { location.href = `?it=${pick.value}${location.hash}`; });
  const go = (id, to) => {
    const link = document.getElementById(id);
    link.hidden = to < 1 || to > latest;
    link.href = `?it=${to}`;
    link.addEventListener('click', e => { e.preventDefault(); location.href = `?it=${to}${location.hash}`; });
  };
  go('it-prev', n - 1);
  go('it-next', n + 1);
})();
