// 一个可以随意试验的小脚本
const workspace = {
  name: 'Folio Desk',
  localFirst: true,
  capabilities: ['explorer', 'editor', 'preview', 'office'],
};

function summarize({ name, capabilities }) {
  return `${name} 支持：${capabilities.join('、')}`;
}

export function boot() {
  const title = summarize(workspace);
  console.log(title);
  return title;
}

boot();
