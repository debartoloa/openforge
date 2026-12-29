// 01_doppio_tubolare_traliccio.scad
// Pezzo A: Doppia bacchetta parallela con traliccio a zig-zag simmetrico
// e codoli cilindrici coassiali alle due estremita.
//
// Verifica quota assemblata (centro-clip <-> centro-clip):
//   C_sx (31.0) + A_sx (190.0) + B (43.0) + A_dx (190.0) + C_dx (31.0) = 485.0 mm ESATTI

lunghezza_corpo = 190.0;    // (485.0 - 43.0 - 2*31.0) / 2 = 190.0 mm netti tra facce di battuta
sporgenza_innesto = 17.5;   // simmetrico: entra 17.5 mm in C (foro 18.0) e in B (foro 20.0)
interasse_y = 32.0;         // distanza centro-centro tra i due tubolari (mm)
diam_tubo = 7.0;            // diametro esterno dei due tubolari principali (mm)
spessore_z = 7.0;           // spessore del corpo traliccio (mm)
spessore_diag = 3.2;        // spessore diagonali (mm)
n_campate = 7;              // dispari per zig-zag alternato simmetrico (passo ~27.1 mm)

// Parametri codoli cilindrici
diam_codolo = 7.0;          // diametro nominale per innesto saldo su B e C
sovrapposizione_x = 2.5;    // rientro dentro la testa del traliccio (mm)
fn_res = 48;

module barra_2d(p1, p2, w) {
    hull() {
        translate(p1) circle(d = w, $fn = fn_res);
        translate(p2) circle(d = w, $fn = fn_res);
    }
}

module traliccio_2d() {
    y0 = 0;
    y1 = interasse_y;
    passo = lunghezza_corpo / n_campate;

    // 1. Due tubolari principali paralleli
    barra_2d([0, y0], [lunghezza_corpo, y0], diam_tubo);
    barra_2d([0, y1], [lunghezza_corpo, y1], diam_tubo);

    // 2. Diagonali a zig-zag singole (senza montanti verticali interni)
    for (i = [0 : n_campate - 1]) {
        x0 = i * passo;
        x1 = (i + 1) * passo;
        if (i % 2 == 0) {
            barra_2d([x0, y0], [x1, y1], spessore_diag);
        } else {
            barra_2d([x0, y1], [x1, y0], spessore_diag);
        }
    }

    // 3. Rinforzi circolari solo sui nodi INTERNI (evita interferenze sulle battute esterne)
    for (i = [1 : n_campate - 1]) {
        x = i * passo;
        y_nodo = (i % 2 == 0) ? y0 : y1;
        translate([x, y_nodo]) circle(d = diam_tubo * 1.12, $fn = fn_res);
    }
}

module corpo_tagliato_netto() {
    // Taglia esattamente a x = 0 e x = lunghezza_corpo per battute piatte e quote precise
    intersection() {
        linear_extrude(height = spessore_z, center = true)
            traliccio_2d();

        translate([lunghezza_corpo / 2, interasse_y / 2, 0])
            cube([lunghezza_corpo, interasse_y + diam_tubo * 2, spessore_z + 2], center = true);
    }
}

module codolo_cilindrico(x_base, y_pos, dir_x) {
    lung = sporgenza_innesto + sovrapposizione_x;
    x_centro = x_base + dir_x * (sporgenza_innesto / 2 - sovrapposizione_x / 2);

    translate([x_centro, y_pos, 0])
        rotate([0, 90, 0])
            cylinder(h = lung, d = diam_codolo, center = true, $fn = fn_res);
}

union() {
    corpo_tagliato_netto();

    // Codoli cilindrici simmetrici sulle 4 estremita
    codolo_cilindrico(0,               0,           -1);
    codolo_cilindrico(0,               interasse_y, -1);
    codolo_cilindrico(lunghezza_corpo, 0,           +1);
    codolo_cilindrico(lunghezza_corpo, interasse_y, +1);
}
