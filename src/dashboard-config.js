import fs from 'node:fs';
import path from 'node:path';
export function dashboardMetadata(root, config, available = []) {
  let local = {};
  try {
    const file = path.join(root, 'personal', 'dashboard.json');
    if (fs.statSync(file).size <= 128_000) local = JSON.parse(fs.readFileSync(file, 'utf8')) || {};
  } catch { /* optional local presets */ }
  return {
    team: local.team && typeof local.team === 'object' ? local.team : {},
    projects: Array.isArray(local.projects) ? local.projects : [],
    hidden: Array.isArray(local.hidden) ? local.hidden : [],
    rows: local.rows && typeof local.rows === 'object' ? local.rows : {},
    marketingStaff: Array.isArray(local.marketingStaff) ? local.marketingStaff : [],
    marketingSchedule: local.marketingSchedule && typeof local.marketingSchedule === 'object' ? local.marketingSchedule : {},
    marketingPlan: local.marketingPlan && typeof local.marketingPlan === 'object' ? local.marketingPlan : {},
    videoProject: typeof local.videoProject === 'string' ? local.videoProject : '',
    assistantName: config.assistantName,
    features: { crm:available.includes('crm'), trading:available.includes('trading'), whatsapp:available.includes('whatsapp'),
      zalo:available.includes('zalo'), webchats:available.includes('webchats'), ...(local.features || {}) },
  };
}
