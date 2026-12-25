// One shared floating tooltip for both views.
const el = d3.select('body').append('div').attr('class', 'tooltip').style('opacity', 0);

export function showTooltip(event, html) {
  el.html(html).style('opacity', 1);
  moveTooltip(event);
}

export function moveTooltip(event) {
  const node = el.node();
  const pad = 14;
  let left = event.clientX + pad;
  let top = event.clientY + pad;
  // keep it inside the window
  if (left + node.offsetWidth > window.innerWidth - 4) left = event.clientX - node.offsetWidth - pad;
  if (top + node.offsetHeight > window.innerHeight - 4) top = event.clientY - node.offsetHeight - pad;
  el.style('left', `${left}px`).style('top', `${top}px`);
}

export function hideTooltip() {
  el.style('opacity', 0);
}
