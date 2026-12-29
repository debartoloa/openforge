// cubo_smussato_test.scad — Cubo smussato di test (20 x 20 x 15 mm)
// Modello rapido di verifica per stampa 3D, orientamento assi e tolleranze.

larghezza = 20;
profondita = 20;
altezza = 15;
raggio_smusso = 2.5;
$fn = 28;

module cubo_smussato(x, y, z, r) {
  dx = x / 2 - r;
  dy = y / 2 - r;
  dz = z / 2 - r;

  hull() {
    for (sx = [-dx, dx], sy = [-dy, dy], sz = [-dz, dz]) {
      translate([sx, sy, sz])
        sphere(r = r);
    }
  }
}

translate([0, 0, altezza / 2])
  cubo_smussato(larghezza, profondita, altezza, raggio_smusso);
