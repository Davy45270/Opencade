export const modules = { tower: 'tour', wind: 'ventilateur', lift: 'ascenseur' };
export const bonuses = { bounce: 'bonus-bounce', burst: 'bonus-burst', fan: 'bonus-fan', flame: 'bonus-flame', grenade: 'bonus-grenade', shield: 'bouclier' };
export const shots = { single: 'tir-single', fan: 'tir-fan', burst: 'tir-burst', bounce: 'tir-bounce', grenade: 'tir-grenade', flame: 'tir-flame', bomb: 'mine' };

// The renderer and loader share the names used outside animated poses.
export const art = {
    direct: {
        superTir: 'super-tir', mLave: 'm-lave', trouDroite: 'trou-droite', trouGauche: 'trou-gauche',
        missile: 'missile', mBombe: 'm-bombe', mSalve: 'm-salve', mArc: 'm-arc',
        flashFan: 'flash-fan', etincelle: 'etincelle', mFaisceau: 'm-faisceau', mProjecteur: 'm-projecteur',
        mMur: 'm-mur', mConduit: 'm-conduit', mRail: 'm-rail', caisse: 'caisse',
        chaine: 'chaine', plateforme: 'plateforme', porte: 'porte', drapeau: 'drapeau',
        cage: 'cage', cageOuverte: 'cage-ouverte', captif0: 'captif0', captif1: 'captif1',
        captif2: 'captif2', captif3: 'captif3', pas0: 'pas0', mCoeur: 'm-coeur',
        interieur: 'interieur', ecrou: 'ecrou', tourelleAttaque: 'tourelle-attaque', tourellePeur: 'tourelle-peur',
        tourelleRepos: 'tourelle-repos', tireurAttaque: 'tireur-attaque', tireurPeur: 'tireur-peur', tireurRepos: 'tireur-repos',
        rampantRepos: 'rampant-repos', rampantAttaque: 'rampant-attaque', kamikazePeur: 'kamikaze-peur', kamikazeRepos: 'kamikaze-repos',
        kamikazeAttaque: 'kamikaze-attaque',
    },
    factory: {
        hut: 'u-four',
        uDanger: 'u-danger', uPonton: 'u-ponton', uCroix: 'u-croix',
    },
    jungle: {
        hut: 'cabane',
        jPierre: 'j-pierre', jDalle: 'j-dalle', jLierre: 'j-lierre',
    },
    night: {
        hut: 'n3-usine',
        n3Acier: 'n3-acier', n3Passerelle: 'n3-passerelle', n3Croix: 'n3-croix',
    },
    desert: {
        hut: 'd3-fort',
        d3Gres: 'd3-gres', d3Passerelle: 'd3-passerelle', d3Croix: 'd3-croix',
    },
    reacteur: {
        reacteurPlasma: 'reacteur-plasma', reacteurOnde: 'reacteur-onde', reacteurBombe: 'reacteur-bombe',
    },
    pilon: {
        pilonOnde: 'pilon-onde',
    },
    faucheuse: {
        faucheuseLame: 'faucheuse-lame',
    },
} as const;
