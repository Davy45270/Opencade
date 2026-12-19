// Explicit inventory of executable fast checks; see docs/node-tests.md for helpers/tools.
export const nodeChecks = [
    ['../tests/e2e/finger-stepped.node.ts'],
    ['../tests/e2e/touch-contract.node.ts'],
    // Start the longest replays first so neither worker leaves a long serial tail.
    ...['derapage', 'character-games-2', 'orbite', 'essaim', 'ferraille',
        'caisses', 'briqueterie', 'character-scenes-2', 'characters',
        'character-finger-4', 'character-games-4', 'character-games', 'character-scenes', 'character-games-3', 'character-scenes-3', 'character-finger-3', 'empilo', 'alunir', 'arcade-art', 'bubble',
        'character-snake-policy', 'finger', 'action-art', 'action-scenes', 'level-catalogue', 'dedale', 'pass76', 'regressions', 'serpentin', 'traverse', 'pepites']
        .map(name => [`validate-${name}.js`, '--checks-only']),
    ['validate-ferraille-levels.js', '--checks-only'],
    ['validate-collier.js'],
    ['validate-gourmandises.js'],
    ['validate-devisso.js'],
    ['validate-demineur.js'],
    ['validate-fusio.js'],
    ['validate-busfolie.js'],
    // Bus en folie, levels 31-60: the committed generation receipt measured again; then the Level Factory command line.
    ['validate-busfolie-campaign.js'],
    ['test-game.js'],
    // Thirty tracks, two seeds, with and without player items, all four rivals.
    ['check-derapage-races.js'],
    ['check-derapage-3d.js'],
    ['check-derapage-cadence.js'],
    ['check-derapage-screen.js'],
    ['measure-derapage-projection.js'],
    ['check-level-catalogue-kart.js'],
    ['validate-marmaille.js'],
    ['validate-sudoku.js', '--checks-only'],
    ['validate-bombercade.js'],
    ['validate-petits-pompiers.js'],
    ['petits-pompiers-scene-oracle.js'],
    ['check-essaim-art.js'],
    ['check-essaim-signature-art.js'],
    ['check-essaim-geometry.js'],
    ['validate-essaim-signature.js'],
    ['check-essaim-signature-mutations.js'],
    ['check-pwa-mutations.js'],
    ['test-dedale.js'],
    ['test-pwa.js'],
    ['test-e2e-impact.js'],
    ['test-ci-e2e-base.js'],
    ['measure-thumbnails.js'],
    ['check-thumbnail-art.js'],
    // bubble-input-check and validate-derapage-historical are imported above.
    // Dérapage mutation audits are explicit offline commands.
    ['validate-artificiers.js'],
    // Image budgets of assets-budget.json, then the tests of the budget check itself.
    ['assets.js', 'check'],
    ['test-assets.js'],
];
