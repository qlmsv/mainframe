// HTTP API: конвейер Идеи → Контент → Реклама → Клиенты (src/pipeline.js) для схемы на Главной.
import { route } from '../router.js';
import * as pipe from '../pipeline.js';

route('GET', '/api/pipeline', () => pipe.pipelineState());
// Пауза и запуск всего конвейера.
route('PUT', '/api/pipeline', ({ body }) => pipe.setOn(body.on !== false));
// Кай будит этап сейчас, вне интервала и часов.
route('POST', '/api/pipeline/:stage/run', async ({ p }) => {
  if (!pipe.stageOf(p.stage)) throw new Error('Нет такого этапа');
  const [s] = await pipe.tick({ force: p.stage });
  if (!s) throw new Error('Этап не запустился');
  return s;
});
// Кай одобряет, отклоняет, отмечает запуск или стоп кампании.
route('PATCH', '/api/mkt/campaigns/:id', ({ p, body }) => {
  if (!['одобрена', 'отказ', 'идёт', 'стоп'].includes(body.status)) throw new Error('Из пульта кампанию можно одобрить, отклонить, запустить или остановить');
  return pipe.updateCampaign(Number(p.id), { status: body.status }, { byOwner: true });
});
