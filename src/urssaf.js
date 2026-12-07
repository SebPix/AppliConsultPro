// Calculs URSSAF : recettes par trimestre, déclarations, charges.
// Fonctions pures (sans base ni interface) pour pouvoir les tester.

export const TAUX_DEFAUT = { taux1: 23.2, taux2: 0.2 } // en %
export const TRIMESTRES = [
  { numero: 1, label: 'Trimestre 1', mois: 'Janvier - Mars' },
  { numero: 2, label: 'Trimestre 2', mois: 'Avril - Juin' },
  { numero: 3, label: 'Trimestre 3', mois: 'Juillet - Septembre' },
  { numero: 4, label: 'Trimestre 4', mois: 'Octobre - Décembre' }
]

export const arrondir = (n) => Math.round((n + Number.EPSILON) * 100) / 100

// Saisie « 1 234,50 » ou « 1234.5 » -> nombre ; null si vide ou illisible
export const lireNombre = (texte) => {
  const s = String(texte ?? '').replace(/[\s  €%]/g, '').replace(',', '.')
  if (!/^\d+(\.\d+)?$/.test(s)) return null
  return Number(s)
}

// Recettes (sommes encaissées) d'une année, par trimestre : [T1, T2, T3, T4]
export const recettesParTrimestre = (seances, annee) => {
  const totaux = [0, 0, 0, 0]
  for (const s of seances) {
    if (!s.date) continue
    const d = new Date(s.date)
    if (d.getFullYear() !== annee) continue
    totaux[Math.floor(d.getMonth() / 3)] += Number(s.montant) || 0
  }
  return totaux.map(arrondir)
}

// Si plusieurs appareils ont créé la même ligne, la plus récente l'emporte
export const laPlusRecente = (liste, trimestre) =>
  liste.filter(d => d.trimestre === trimestre)
    .sort((a, b) => (b.updatedAt || 0) - (a.updatedAt || 0))[0] || null

// Une ligne par trimestre + les totaux
export const bilanUrssaf = (recettes, enregistrements, taux) => {
  const tauxTotal = arrondir(taux.taux1 + taux.taux2)
  const lignes = TRIMESTRES.map((t, i) => {
    const ca = recettes[i]
    const declaration = laPlusRecente(enregistrements, t.numero)
    const declare = declaration ? Number(declaration.montant) : null
    const charges = declaration ? arrondir(declare * tauxTotal / 100) : null
    return {
      ...t,
      ca,
      declaration,
      declare,
      ecart: declaration ? arrondir(ca - declare) : 0, // > 0 : manque ; < 0 : trop
      charges,
      statut: !declaration ? 'avenir' : (declaration.paye ? 'paye' : 'apayer')
    }
  })

  const somme = (f) => arrondir(lignes.reduce((acc, l) => acc + f(l), 0))
  return {
    lignes,
    tauxTotal,
    totaux: {
      ca: somme(l => l.ca),
      declare: somme(l => l.declare ?? 0),
      charges: somme(l => l.charges ?? 0),
      chargesPayees: somme(l => l.statut === 'paye' ? l.charges : 0),
      chargesAPayer: somme(l => l.statut === 'apayer' ? l.charges : 0),
      resteARegler: somme(l => l.declaration ? 0 : l.ca), // recettes des trimestres non déclarés
      manque: somme(l => Math.max(0, l.ecart)),
      trop: somme(l => Math.max(0, -l.ecart))
    },
    nbNonDeclares: lignes.filter(l => !l.declaration).length
  }
}
