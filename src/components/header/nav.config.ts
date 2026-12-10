export interface NavLink {
    title: string
    href: string
    desc?: string
    /** consecutive sub-links sharing a group label render under one heading */
    group?: string
    hidden?: boolean
    subLinks?: NavLink[]
}

export const links: NavLink[] = [
    {
        title: "La Fédération",
        href: "/a-propos",
        subLinks: [
            {
                title: "Qu'est-ce que la FARE ?",
                href: "/a-propos",
                group: "Découvrir",
                desc: "Nos missions, nos valeurs, notre histoire"
            },
            {
                title: "Le Bureau",
                href: "/a-propos/bureau",
                group: "Découvrir"
            },
            {
                title: "Les Associations du réseau",
                href: "/a-propos/reseau",
                group: "Découvrir"
            },
            {
                title: "Nos partenaires",
                href: "/a-propos/partenaires",
                group: "Découvrir"
            },
            {
                title: "Rejoindre la FARE",
                href: "/a-propos/adhesion",
                group: "S'engager & ressources",
                desc: "Conditions & démarche"
            },
            {
                title: "Presse",
                href: "/presse",
                group: "S'engager & ressources",
                desc: "Communiqués & dossiers de presse"
            },
            {
                title: "FAGE",
                href: "/representation/fage",
                group: "S'engager & ressources",
                desc: "Notre fédération nationale"
            },
            {
                title: "Nous contacter",
                href: "/a-propos/contact",
                group: "S'engager & ressources",
                desc: "Écrire à la fédération"
            }
        ]
    },
    {
        title: "Nos élu·es",
        href: "/representation/nos-elues"
    },
    {
        title: "Projets",
        href: "/projets",
        subLinks: [
            {
                title: "AGORATour",
                href: "/projets/agorae",
                desc: "Distributions alimentaires sur les campus"
            },
            {
                title: "Bouge Ta Prison",
                href: "/projets/bouge-ta-prison",
                desc: "Tutorat en milieu carcéral"
            },
            {
                title: "Bagad'Asso",
                href: "/projets/bagad-asso",
                desc: "Prêt de matériel aux associations"
            }
        ]
    },
    {
        title: "Don",
        href: "/don"
    },
    {
        title: "Formation",
        href: "/formation",
        hidden: true,
        subLinks: [
            {
                title: "Education populaire & politique de formation",
                href: "/formation/educ-pop-et-politique-de-formation",
                hidden: true
            },
            {
                title: "Évènements",
                href: "/formation/evenements",
                hidden: true
            },
            {
                title: "Catalogue de formation",
                href: "/formation/catalogue-de-formation",
                hidden: true
            },
            {
                title: "Demande de formation",
                href: "/formation/demande-de-formation"
            }
        ]
    }
]
