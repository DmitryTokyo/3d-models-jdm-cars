# Роадмап: Toyota Cresta JZX90 в Blender

Цель — кузов из Blender в фотостудии Three.js, который совпадает с фото со всех сторон.
Модель Three.js остаётся источником размеров и деталей. Новых итераций в ней не делаем.

Работаем по этапам сверху вниз. Следующий этап начинаем, когда задачи прошлого этапа закрыты.
Задачи живут в [GitHub Issues](https://github.com/DmitryTokyo/3d-models-jdm-cars/issues).
Этап задачи задаёт лейбл `этап N: …`, статус — лейбл `todo`, `in progress` или `done` (см. [CONTRIBUTING.md](../CONTRIBUTING.md)).
Что уже сделано, записано в [history.md](history.md).

## Этап 1: гладкий кузов

Кузов и стёкла уже есть. Остались дефекты поверхности: на них детали лягут криво.

- [#2](https://github.com/DmitryTokyo/3d-models-jdm-cars/issues/2) Убрать вертикальные светлые полосы на заднем крыле. — не дефект, отражения студии
- [#3](https://github.com/DmitryTokyo/3d-models-jdm-cars/issues/3) Убрать ямку 5 мм за нижней кромкой носа. — сделано
- [#5](https://github.com/DmitryTokyo/3d-models-jdm-cars/issues/5) Убрать рябь у нижнего края заднего бампера. — сделано
- [#6](https://github.com/DmitryTokyo/3d-models-jdm-cars/issues/6) Убрать волну кромки у углов носа. — сделано
- [#15](https://github.com/DmitryTokyo/3d-models-jdm-cars/issues/15) Опустить боковые стёкла под край крыши и дать ширину передним стойкам. — сделано
- [#16](https://github.com/DmitryTokyo/3d-models-jdm-cars/issues/16) Поднять скошенный верх переда у носа до контура фото. — сделано
- [#17](https://github.com/DmitryTokyo/3d-models-jdm-cars/issues/17) Убрать выступ-полку на передке у носа. — сделано

Этап закрыт, когда блики на кузове идут ровными полосами со всех видов.

## Этап 2: детали кузова

- [#7](https://github.com/DmitryTokyo/3d-models-jdm-cars/issues/7) Прорезать швы капота, дверей и крышки багажника. — сделано
- [#8](https://github.com/DmitryTokyo/3d-models-jdm-cars/issues/8) Повторить три линии на заднем крыле и бампере. — сделано
- [#4](https://github.com/DmitryTokyo/3d-models-jdm-cars/issues/4) Сделать фары и решётку.
- [#14](https://github.com/DmitryTokyo/3d-models-jdm-cars/issues/14) Убрать волну заднего торца под фонарями. — сделано
- [#9](https://github.com/DmitryTokyo/3d-models-jdm-cars/issues/9) Сделать задние фонари.
- [#10](https://github.com/DmitryTokyo/3d-models-jdm-cars/issues/10) Сделать зеркала, ручки дверей, эмблемы и спойлер.

Этап закрыт, когда все детали из модели Three.js есть в Blender и совпадают с фото.

## Этап 3: колёса и сцена

- [#11](https://github.com/DmitryTokyo/3d-models-jdm-cars/issues/11) Сделать колёса с литыми дисками по фото.
- [#12](https://github.com/DmitryTokyo/3d-models-jdm-cars/issues/12) Поставить кузов Blender в сцену Three.js: студия, краска, камера.

Этап закрыт, когда машина из Blender стоит в студии на настоящих колёсах.

## Этап 4: сверка с фото

- [#13](https://github.com/DmitryTokyo/3d-models-jdm-cars/issues/13) Сверить модель с фото по всем ракурсам.

Этап закрыт, когда модель Blender по фото не хуже модели Three.js. Тогда она становится основной.

## Как менять роадмап

- Новый дефект или деталь — новая issue с лейблом этапа. Добавь её в список этапа здесь.
- Закрытую задачу оставь в списке и допиши в конце «— сделано».
