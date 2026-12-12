// Drag-and-drop of columns (box mode), shared by the editor boxes and the preview handles.

const DRAG_TYPE = 'text/x-cheat-col';
let dragFromKey = null;

export function makeDragSource(el, key) {
  el.setAttribute('draggable', 'true');
  el.addEventListener('dragstart', (e) => {
    dragFromKey = key;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData(DRAG_TYPE, key);
    e.dataTransfer.setData('text/plain', '');
    document.body.classList.add('col-dragging');
  });
  el.addEventListener('dragend', () => {
    dragFromKey = null;
    document.body.classList.remove('col-dragging');
    document.querySelectorAll('.drop-target').forEach((x) => x.classList.remove('drop-target'));
  });
}

/** onDrop(fromKey, toKey) is called when a dragged column is dropped on `el`. */
export function makeDropTarget(el, key, onDrop) {
  el.addEventListener('dragover', (e) => {
    if (!dragFromKey) return;
    e.preventDefault();
    e.dataTransfer.dropEffect = 'move';
    el.classList.add('drop-target');
  });
  el.addEventListener('dragleave', (e) => {
    if (!el.contains(e.relatedTarget)) el.classList.remove('drop-target');
  });
  el.addEventListener('drop', (e) => {
    if (!dragFromKey) return;
    e.preventDefault();
    el.classList.remove('drop-target');
    onDrop(e.dataTransfer.getData(DRAG_TYPE) || dragFromKey, key);
  });
}
