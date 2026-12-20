# 3D-машины

3D-модели машин в браузере на Three.js.

- Toyota Cresta JZX90 на Three.js: `cars/toyota-cresta-jzx90/threejs/`.
- Кузов Toyota Cresta JZX90 из Blender: `cars/toyota-cresta-jzx90/blender/`.
- История проекта и решений: [docs/history.md](docs/history.md).
- Роадмап и этапы работы: [docs/roadmap.md](docs/roadmap.md).

## Как открыть модель

1. Установи зависимости в корне репозитория:

   ```sh
   npm install
   ```

2. Запусти сервер превью в корне репозитория:

   ```sh
   python3 tools/serve.py 8765
   ```

3. Открой в браузере http://127.0.0.1:8765/cars/toyota-cresta-jzx90/threejs/.

## Как собрать кузов в Blender

Кузов строит скрипт `cars/toyota-cresta-jzx90/blender/body.py`.
Готовые файлы не хранятся в git, поэтому сначала собери их.

1. Запусти скрипт в корне репозитория:

   ```sh
   blender -b --factory-startup -P cars/toyota-cresta-jzx90/blender/body.py
   ```

   Скрипт пишет `build/body.glb` для браузера и `build/body.blend` для Blender.
2. Открой в браузере http://127.0.0.1:8765/cars/toyota-cresta-jzx90/blender/.

Флажок «сетка Blender» показывает исходную сетку до сглаживания.

## Фото для сравнения

Фото машин не хранятся в git.
Они лежат в папке workspace `assets/<машина>/photos/`.
Страница загружает их через ссылку `assets` в корне репозитория.
Без фото модель открывается, но сравнение с фото не работает.
Если ссылки нет, создай её в корне репозитория:

```sh
ln -s ../assets assets
```

## Адрес страницы

- `?it=N` открывает итерацию N. Без него открывается последняя.
- `?view=side` открывает вид сбоку. Другие виды: `front`, `rear`, `free`.
- Кнопка «Копировать ракурс» копирует ссылку с текущей камерой.
