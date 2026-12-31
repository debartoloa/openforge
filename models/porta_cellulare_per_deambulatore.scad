// ============================================================================
// PORTA CELLULARE PER DEAMBULATORE (TUBO Ø 20 mm)
// Design in 2 pezzi: Culla + Morsetto a vite (Zero supporti, veloce in WASM)
// Unità: millimetri (mm)
// ============================================================================

$fn = 48;

// --- COSA MOSTRARE / ESPORTARE ---
// Opzioni: "entrambi", "culla", "morsetto"
parte = "entrambi";

// --- MISURE TELEFONO (CON CUSTODIA A LIBRO) ---
larg_tel    = 90.0;   // Larghezza interna culla (telefono ~79-80mm + gioco)
spess_tel   = 30.0;   // Spessore interno culla (custodia a libro)
alt_culla   = 140.0;  // Altezza schienale (lascia sporgere la cima per afferrarlo)
spess_paret = 3.2;    // Spessore pareti culla
labbro_ant  = 8.0;    // Quanto rientrano le alette davanti allo schermo

// --- MISURE TUBOLARE DEAMBULATORE ---
d_tubo      = 24.2;   // Diametro tubo 24 mm (+0.2 mm di tolleranza)
alt_mors    = 24.0;   // Altezza (larghezza fascia) del morsetto sul tubo
spess_mors  = 4.0;    // Spessore anello del morsetto

// --- VITERIA DI FISSAGGIO ---
d_vite_culla = 5.3;   // Foro passante per vite M5 (unione culla-morsetto)
d_dado_m5    = 9.4;   // Diametro circoscritto sede esagonale dado M5
d_vite_clip  = 4.3;   // Foro passante per vite M4 (serraggio morsetto sul tubo)

// ============================================================================
// POSIZIONAMENTO SUL PIATTO DI STAMPA (Z = 0)
// ============================================================================
if (parte == "culla") {
    culla_telefono();
} else if (parte == "morsetto") {
    morsetto_tubo();
} else {
    // Entrambi affiancati, già orientati per la stampa senza supporti
    translate([-larg_tel/2 - 15, 0, 0]) culla_telefono();
    translate([30, 0, 0])               morsetto_tubo();
}

// ============================================================================
// PEZZO 1: CULLA PORTA CELLULARE (stampa piatta di schiena)
// ============================================================================
module culla_telefono() {
    w_est = larg_tel + 2 * spess_paret;
    h_tot = spess_paret + spess_tel + spess_paret;
    
    difference() {
        union() {
            // 1. Schienale pieno arrotondato
            linear_extrude(height = spess_paret)
                rettangolo_arrotondato(w_est, alt_culla, 6);
            
            // 2. Tasca inferiore a "U" (altezza 55 mm dal fondo)
            difference() {
                translate([0, -alt_culla/2 + 27.5, 0])
                    linear_extrude(height = h_tot)
                        rettangolo_arrotondato(w_est, 55, 6);
                
                // Scavo interno telefono
                translate([0, -alt_culla/2 + 27.5 + spess_paret, spess_paret])
                    cube([larg_tel, 55, spess_tel + 0.1], center = false);
                // Correzione centratura scavo X
                translate([-larg_tel/2, -alt_culla/2 + spess_paret, spess_paret])
                    cube([larg_tel, 60, spess_tel]);
                
                // Apertura frontale per schermo
                translate([-(larg_tel - 2*labbro_ant)/2, -alt_culla/2 + spess_paret + 6, spess_paret])
                    cube([larg_tel - 2*labbro_ant, 60, spess_tel + spess_paret + 2]);
                
                // Intaglio inferiore per cavo di ricarica (largo 24 mm)
                translate([-12, -alt_culla/2 - 1, spess_paret])
                    cube([24, spess_paret + 10, spess_tel + spess_paret + 2]);
            }
            
            // 3. Alette laterali superiori di contenimento (a 35 mm dalla cima)
            for (s = [-1, 1]) {
                translate([s * (larg_tel/2 + spess_paret/2), alt_culla/2 - 38, 0]) {
                    // Parete laterale
                    translate([-spess_paret/2, -14, 0])
                        cube([spess_paret, 28, h_tot]);
                    // Labbro frontale di ritenuta
                    translate([s > 0 ? -labbro_ant : 0, -14, spess_paret + spess_tel])
                        cube([labbro_ant + spess_paret/2, 28, spess_paret]);
                }
            }
        }
        
        // Foro centrale per vite M5 (posizionato leggermente sotto la metà per bilanciare il peso)
        translate([0, -10, -1])
            cylinder(d = d_vite_culla, h = spess_paret + 2);
        
        // Sede incassata per testa vite M5 (così resta a filo e non graffia la custodia)
        translate([0, -10, spess_paret - 1.8])
            cylinder(d = 9.8, h = 2.5);
    }
}

// ============================================================================
// PEZZO 2: MORSETTO PER TUBOLARE Ø 20 mm (stampa piatta su Z = 0)
// ============================================================================
module morsetto_tubo() {
    r_int = d_tubo / 2;
    r_est = r_int + spess_mors;

    // --- PARAMETRI RAPIDI DELLE ALETTE ---
    dist_linguette  = 14.0;  // Distanza (fessura) tra le 2 linguette
    spess_linguetta = 4.5;  // Spessore della singola linguetta
    sporg_alette    = 6.5;  // Quanto sporgono fuori dall'anello

    largh_blocco = dist_linguette + 2 * spess_linguetta;
    lung_blocco  = spess_mors + 1 + sporg_alette;

    // Punto X esatto dove la faccia esterna piatta incontra la curva dell'anello
    x_inizio_faccia = sqrt(pow(r_est, 2) - pow(largh_blocco / 2, 2));
    x_fine_alette   = r_est + sporg_alette;
    x_centro_foro   = (x_inizio_faccia + x_fine_alette) / 2;

    difference() {
        union() {
            // 1. Anello principale attorno al tubolare
            cylinder(r = r_est, h = alt_mors);

            // 2. Alette anteriori di serraggio (verso +X)
            translate([r_int - 1, -largh_blocco / 2, 0])
                cube([lung_blocco, largh_blocco, alt_mors]);

            // 3. Base piatta di appoggio per la culla (verso -X)
            translate([-r_est - 6, -12, 0])
                cube([10, 24, alt_mors]);
        }

        // Foro centrale per il tubolare
        translate([0, 0, -1])
            cylinder(r = r_int, h = alt_mors + 2);

        // Taglio di apertura tra le alette anteriori
        translate([r_int - 2, -dist_linguette / 2, -1])
            cube([lung_blocco + 4, dist_linguette, alt_mors + 2]);

        // Foro trasversale per vite di serraggio M4 (centrato sulla faccia piana)
        translate([x_centro_foro, 0, alt_mors / 2])
            rotate([90, 0, 0])
                cylinder(d = d_vite_clip, h = largh_blocco + 4, center = true);

        // Foro per vite M5 di aggancio culla (asse X)
        translate([-r_est - 7, 0, alt_mors / 2])
            rotate([0, 90, 0])
                cylinder(d = d_vite_culla, h = 15);

        // Sede esagonale incassata per dado M5 (sul lato interno verso il tubo)
        translate([-r_est - 1.5, 0, alt_mors / 2])
            rotate([0, 90, 0])
                cylinder(d = d_dado_m5, h = 5, $fn = 6);
    }
}

// ============================================================================
// UTILITY 2D
// ============================================================================
module rettangolo_arrotondato(w, h, r) {
    offset(r = r)
        square([w - 2*r, h - 2*r], center = true);
}