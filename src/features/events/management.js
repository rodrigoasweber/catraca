// Registro de seções da página de gestão (R04). Features posteriores (check-in, cancelamento,
// painel) se registram aqui sem editar a view de F02.
const sections = [];

/** section = { id, order, render: async ({ event, user, flash }) => html } */
export function registerManagementSection(section) {
  const i = sections.findIndex((s) => s.id === section.id);
  if (i >= 0) sections.splice(i, 1);
  sections.push(section);
  sections.sort((a, b) => a.order - b.order);
}

export function managementSections() {
  return [...sections];
}
