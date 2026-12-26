import { pixels, type Grid, type Field } from "./fields";

// Une seule copie de la grille par couche. Les déplacements n'envoient
// au worker que des coordonnées de tuiles, jamais la matrice de la caméra.
let grid: Grid, field: Field;
self.onmessage = ({ data }) => {
  if (data.grid) {
    grid = data.grid;
    field = data.field;
    return;
  }
  const { id, x, y, z, size } = data;
  const rgba = pixels(grid, field, z, x, y, size);
  self.postMessage({ id, rgba }, { transfer: [rgba.buffer] });
};
