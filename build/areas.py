"""Text for the city pages. Edit here, then run: python build/pages.py

Only add a city when there are real photos of work there, and write its text from those photos.
If a page would still make sense with another city's name in it, rewrite it: search engines treat
near-copies as spam. Photos must be on the homepage too; size and description are read from there.
Links: [words](services/flooring), [words](blog/...), [words](estimate).
"""

AREAS = [
    dict(
        slug="surrey", name="Surrey",
        title="Renovation Contractor in Surrey, BC: Our Projects | Sahig",
        description="See a Surrey home go from dark kitchen to open plan, a backyard putting green, epoxy garage floor, stairs and bathroom. Free visit and estimate.",
        h1="Renovations, floors and yards in Surrey",
        lead="A home redrawn around its kitchen. A bare yard turned into a putting green. Floors, stairs, a garage and a shower. All of it photographed on our Surrey jobs.",
        photo="open-plan-kitchen-living-room-renovation",
        jobs=[
            ("One home, drawn first and then renovated", [
                "The old kitchen had dark cabinets, a striped backsplash and a small peninsula that closed it in. We drew the space, then designed the new [kitchen](services/kitchen-renovations) in 3D around one large island with an angled end.",
                "Compare the design with the finished room. The island kept its angle. Flat taupe cabinets run along two walls, with lights under the upper ones and a white counter below.",
                "The same home got a TV wall framed in wood slats, a bathroom with a glass screen on the tub and a lit mirror, and light wood stairs with black metal balusters.",
            ], [
                ("kitchen-before-renovation", "Before"), ("kitchen-renovation-3d-design", "3D design"), ("kitchen-renovation-white-island", "Finished"),
                ("tv-feature-wall-wood-slats", "TV wall with wood slats"), ("bathroom-renovation-tub-glass-screen", "Bathroom"), ("wood-staircase-black-metal-railing", "Stairs, from above")]),
            ("Bare ground to a putting green", [
                "A putting green is only as true as the ground below it. Here the soil was compacted first. Then the turf went down and was filled with sand.",
                "Around the green there is a new lawn, a planting bed along the fence and stepping stones to the side of the house. In a front yard, large concrete slabs curve through dark gravel. See more [yard work](services/yards-and-landscaping).",
            ], [
                ("backyard-base-compaction-before-turf", "Compacting the ground"), ("backyard-putting-green-lawn-and-covered-deck", "The green beside the covered deck"),
                ("backyard-putting-green-landscaping-aerial-view", "Lawn, planting and stepping stones"), ("stepping-stone-path-gravel-front-yard", "Front yard path")]),
            ("A condo floor, a staircase and a garage", [
                "Three hard-working surfaces. Vinyl plank runs up to the window wall of a condo with a wide city view. Acacia treads sit against plain white risers, so each step is easy to see.",
                "The garage has an [epoxy flake floor](services/epoxy-floors): grey flakes under a glossy clear coat, with no joints between planks or tiles.",
            ], [
                ("condo-vinyl-plank-floor-city-view-surrey", "Vinyl plank in a condo"), ("custom-acacia-stairs-white-risers-surrey", "Acacia stairs"), ("garage-epoxy-flake-floor-close-up", "Epoxy flake garage floor")]),
            ("A shower with a sliding door", [
                "A sliding glass door never swings into the room, which helps when the toilet is right beside the shower. Marble-look walls carry on past the glass, so the [bathroom](services/bathroom-renovations) reads as one space.",
            ], [("bathroom-renovation-marble-look-sliding-shower-surrey", "Sliding glass shower")]),
        ],
        faq=[
            ("How long do permits take in Surrey?", "It varies with the work and with how busy the city is. Structural changes usually take longer to review than simple ones. We help you with the permit and plan the build around it."),
            ("Will my finished kitchen look like the 3D design?", "That is the point of doing it. Look at the design and the finished kitchen above. You can change the layout and materials before we build."),
            ("Can I hire you for only the garage or the stairs?", "Yes. We take on floors, garages and stairs on their own as well as full renovations."),
        ],
        services=["home-renovations", "kitchen-renovations", "bathroom-renovations", "flooring", "epoxy-floors", "yards-and-landscaping"],
    ),
    dict(
        slug="north-vancouver", name="North Vancouver",
        title="Home Renovation Contractor in North Vancouver | Sahig",
        description="See the interiors we did in a new North Vancouver home, plus an amenity lounge, a tub surround and a condo floor. Free visit and estimate.",
        h1="Homes, kitchens and bathrooms in North Vancouver",
        lead="We did all the interiors of this new three-storey home, from the kitchen to the last bathroom. You can also see an amenity lounge, a tub wall and a condo floor.",
        photo="modern-kitchen-open-plan-stairs-north-vancouver",
        jobs=[
            ("A new home, and all of its interiors", [
                "Two photos show the house from outside, first as a building site and then finished. Our work is what you see once you walk in.",
                "Pale wood covers the kitchen cabinets from floor to ceiling. The stone on the island runs down its end to the floor. Glass along the stairs lets daylight through, and a thin line of light follows the steps.",
                "A dark slat wall gives the dining room some weight. The ensuite pairs two oval mirrors with black taps and a walk-in shower. The suite has a [kitchen](services/kitchen-renovations) of its own in the same pale wood.",
            ], [
                ("new-home-exterior-during-construction", "The home during construction"), ("new-home-exterior-finished-north-vancouver", "The home where we did the interiors"), ("modern-kitchen-stone-island-light-wood-north-vancouver", "Stone island"),
                ("dining-room-wood-slat-wall-north-vancouver", "Dining room"), ("modern-ensuite-double-vanity-oval-mirrors", "Ensuite"), ("modern-bathroom-tub-stone-look-tile", "Main bathroom"), ("suite-kitchen-light-wood-cabinets-north-vancouver", "Suite kitchen")]),
            ("An amenity lounge with one floor throughout", [
                "A pool table, café tables, window benches and deep armchairs share this room. One wood-look floor runs under all of them, so the lounge feels like one place.",
                "Planning a lounge, gym or office? We draw [commercial spaces](services/commercial-renovations) in 3D too, so everyone who has to approve the room can see it first.",
            ], [
                ("amenity-lounge-wood-floor-pool-table-north-vancouver", "Pool table and seating"), ("amenity-lounge-wood-floor-seating-north-vancouver", "Café tables and window bench")]),
            ("A tub wall and a condo floor", [
                "The tub wall is large beige tile, with one strip of flat pebbles running up behind the shower. In the condo, dark laminate [flooring](services/flooring) runs to the glass, facing a forested hillside.",
            ], [
                ("bathroom-tub-surround-pebble-accent-north-vancouver", "Tub with a pebble strip"), ("dark-laminate-floor-condo-view-north-vancouver", "Dark laminate in a condo")]),
        ],
        faq=[
            ("Do you renovate small bathrooms?", "Yes. We can do a single bathroom, and it gets a drawing and a 3D design like any bigger job."),
            ("How early do I need to order a kitchen like this one?", "Custom cabinets take 6 to 10 weeks to build, so we order them before demolition. Counters are measured once the cabinets are in and take another 7 to 14 days."),
            ("Who do I deal with during the work?", "One team. We do the drawings, the 3D design, the permit help and the build. That is what [design-build](services/design-build) means."),
        ],
        services=["design-build", "home-renovations", "kitchen-renovations", "bathroom-renovations", "commercial-renovations", "flooring"],
    ),
    dict(
        slug="burnaby", name="Burnaby",
        title="Bathroom Renovations and Flooring in Burnaby | Sahig",
        description="Black marble-look tile, a narrow walk-in shower, penthouse hardwood and commercial tile: real Burnaby jobs by Sahig. Free visit and estimate.",
        h1="Bathrooms and floors in Burnaby",
        lead="Black tile from wall to floor, a shower fitted into a narrow gap, hardwood high above the trees, and a tall tiled wall in a commercial kitchen.",
        photo="black-marble-look-bathroom-shower-tub-burnaby",
        jobs=[
            ("Big and black, or narrow and white", [
                "Large black tile with white veins covers the long wall and carries on across the floor. A pale vanity with two sinks and lit mirrors keeps it from feeling dark. At the other end, clear glass separates the shower from a built-in tub.",
                "The second [bathroom](services/bathroom-renovations) had far less room to work with. The shower sits between two walls, open at the front, with a small niche for bottles. White marble-look tile covers its walls, its curb and the floor outside. The shower floor is dark.",
            ], [
                ("black-marble-look-bathroom-double-vanity", "Double vanity and lit mirrors"), ("black-marble-look-bathroom-shower-tub-burnaby", "Glass shower beside the tub"), ("narrow-shower-marble-look-tile-burnaby", "Narrow walk-in shower")]),
            ("Hardwood high up in a penthouse", [
                "We took this photo from the upper level while work went on below. Wide boards run right up to the railing, with windows two storeys tall on the other side.",
                "With that much daylight, you notice every dip. Before wood goes down we check that the floor is flat to 3/16 inch over 10 feet, and the boards spend 48 to 72 hours in the home to adjust to its air. Where the floor is off, [levelling](services/floor-levelling) comes first.",
            ], [("penthouse-hardwood-floor-burnaby", "Upper level of the penthouse")]),
            ("Tile for a commercial kitchen", [
                "White subway tile climbs this tall wall, cut around a doorway and a smaller opening while the pipes and wires were still exposed.",
                "We work in offices, gyms, lounges and shops too. See more of our [commercial work](services/commercial-renovations).",
            ], [
                ("commercial-white-subway-tile-wall-burnaby", "Subway tile wall")]),
        ],
        faq=[
            ("Is black tile a good idea in a bathroom?", "It can be, with enough light. The bathroom above uses lit mirrors, a pale vanity and a lighter wall across from the black one. You will see the balance in 3D before you choose."),
            ("My bathroom is narrow. Can it have a walk-in shower?", "Often, yes. We measure it on the free visit and draw what fits. The narrow shower above has no door, so nothing has to swing open."),
            ("Can new hardwood go over my old floor?", "We have to see what is under it first. Soft spots, humps and damp need fixing before new [flooring](services/flooring) goes on top."),
        ],
        services=["bathroom-renovations", "flooring", "floor-levelling", "commercial-renovations"],
    ),
    dict(
        slug="langley", name="Langley",
        title="Bathroom Renovations in Langley, BC | Sahig",
        description="A Langley ensuite with marble-look walls, a lit shower niche and a freestanding tub, and how we waterproof, slope and tile a shower. Free estimate.",
        h1="Bathroom renovations in Langley",
        lead="Marble-look walls, a shower with a glowing niche and a tub that stands on its own. Here is what you can see in this Langley work, and what matters behind the tile.",
        photo="ensuite-renovation-marble-look-tile-freestanding-tub",
        jobs=[
            ("Start with where people stand", [
                "A long vanity takes one side. The shower and the tub share the other. That leaves a clear path down the middle, with room for two people at the sinks.",
                "The vanity is one long grey cabinet with two sinks and black taps. Lit mirrors hang above it with a dark shelf between them. At the far end, a wall of dark wood-look tile stops all that white from feeling cold.",
            ], [("floating-double-vanity-marble-look-wall-langley", "Double vanity and lit mirrors")]),
            ("A shower that sends the water where it should go", [
                "A shower like this has two places where water likes to sit: the flat top of the bench and the bottom of the niche. Tile and grout do not stop water on their own. The membrane behind them does, so it goes on the walls and the floor before any tile.",
                "Then comes the slope. The shower floor drops 1/4 inch for every foot, toward the drain. It is hard to see and you would notice quickly if it was missing.",
            ], [("walk-in-shower-lit-niche-marble-look-tile", "Lit niche, bench and black fixtures")]),
        ],
        facts_title="Why big tile needs more care",
        facts=[
            ("Fewer grout lines", "Tile this size lets the veins run across a whole wall. It also bridges dips that small tile would follow, and that is how it cracks."),
            ("1/8 inch in 10 feet", "How flat the floor must be first. Older plywood floors in Langley often need levelling to get there."),
            ("95% covered", "How much of each shower tile should sit in mortar. We coat the back of the tile as well as the floor or wall."),
        ],
        faq=[
            ("Can I have a heated floor under tile?", "Yes. It needs a layer that lets the floor move without cracking the tile. Our [heated floor guide](blog/installing-tile-over-hydronic-radiant-heating-schluter-ditra-vs-direct-mortar-bed) compares two ways to do it."),
            ("Do you install tile in other rooms?", "Yes. We tile kitchens, entries and heated floors too, with or without a renovation."),
            ("Is it real marble?", "The walls in these photos are marble-look, not marble. Tell us which you like and we will show it in your 3D design."),
        ],
        services=["bathroom-renovations"],
        guides=["installing-large-format-tile-master-guide-to-mortar-coverage-and-leveling-clips"],
    ),
]
