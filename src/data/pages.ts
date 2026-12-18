import catalog from "./data.json";

const vail = "louis-the-child-new-years-eve-vail";
const fisher = "fisher-bloomington-speedway";
const omnom = "omnom-a-sig-indiana-university";
const crested = "private-client-timecoded-light-show-peak-crested-butte";
const foam = "foam-wonderland-denver";
const fort = "fort-collins-video-wall";
const oddMob = "odd-mob-fox-boulder";

const unity = "unity-elite-pro-40-fb4";
const cdj = "alpha-theta-cdj-3000x-professional-dj-multi-player";
const matrix = "artfox-matrix-hybrid-cmy-460-moving-head";
const videoWall = "led-video-wall-panel-500mm-2-9mm";
const processor = "novastar-vx400";

export const home = {
  title: "Full-Service Live Event Production",
  description:
    "Hot Beam Productions is a live event production company based in Boulder, Colorado. We produce concerts, corporate events and festivals in Denver and across the country. Our in-house teams design and run lighting, lasers and video.",
  cta: "Request a proposal",
  reel: {
    imageUrl: "/reel/show-loop.webp?v=4",
    alt: "OMNOM at Indiana University, the Fox Theatre before doors, show controls in Boulder and New Orleans, and lasers over GUDFELLA’s stage",
    videoUrl: "/reel/show-loop.mp4?v=4",
    mobileVideoUrl: "/reel/show-loop-mobile.mp4?v=4",
  },
  featuredProjects: [omnom, crested],
  servicesHeading: "Production design & management",
  servicesText:
    "Our designers and crews take a show from the first stage drawing through the final performance. We lead full productions and work alongside touring and in-house teams.",
  rentalHeading: "Equipment rentals",
  rentalDescription:
    "Lighting, lasers, LED video, staging and DJ backline are available as individual rentals or complete production packages.",
  rentalLink: "Browse equipment",
  seoTitle: "Colorado Live Event Production Company",
  seoDescription:
    "Full-service production for concerts, corporate events and festivals in Denver, Boulder and nationwide. See Hot Beam’s work and request a proposal.",
};

export const navigation = {
  links: [
    { label: "Production Services", href: "/production" },
    { label: "Our Work", href: "/work" },
    { label: "Equipment Rentals", href: "/rentals" },
    { label: "About Us", href: "/about" },
  ],
  contactLabel: "Contact Us",
  concerts: "Concerts & Touring",
  corporate: "Corporate Events",
  festivals: "Festivals",
};

export const footer = {
  headline: "Production & rental inquiries",
  description: "Boulder, Colorado · Available nationwide",
  contactLabel: "Contact us",
  workLabel: "Our work",
  rentalLabel: "Equipment rentals",
};

export const contact = {
  title: "Contact Hot Beam",
  description:
    "Request a production proposal, check equipment availability or reach our team directly.",
  directHeading: "Phone & email",
  locationText:
    "We produce events nationwide. For projects with a technical rider, production brief or equipment list, please send files by email.",
  productionLabel: "Production",
  rentalLabel: "Equipment rental",
  generalLabel: "General contact",
  rentalHelp:
    "Include quantities, rental dates and location with your request. We’ll follow up with availability and pricing.",
  laserHelp:
    "For equipment-only laser rentals, we verify qualifications privately by email. Please omit credentials from this form.",
  productionHelp:
    "Describe the event, expected attendance and any production requirements you already know.",
  submitLabel: "Send inquiry",
  successTitle: "Thank you for contacting Hot Beam",
  successMessage: "We’ve received your inquiry. Our team will respond within three business days.",
  seoTitle: "Contact Our Production & Rental Team",
  seoDescription:
    "Contact Hot Beam Productions in Boulder, Colorado, for a production proposal, an equipment rental quote or questions about your event.",
};

const company = catalog.about;
export const about = {
  title: company.heading.label,
  headline: company.heading.title,
  description: company.heading.subtitle,
  heading: company.storyTitle,
  story: company.story,
  teamHeading: "Founders",
  crewHeading: "Operations & lighting",
  team: [...company.partners, ...company.crew].map((person) => ({
    name: person.name,
    role: person.role,
    description: person.bio,
    founder: company.partners.some((founder) => founder.id === person.id),
    laserSafetyOfficer: person.laserSafetyOfficer,
  })),
  showStats: false,
  stats: company.stats.map(({ label, value }) => ({ label, figure: value })),
  principlesHeading: "Our specialties",
  principles: company.values,
  closing: company.closingCta,
  seoTitle: "About Our Live Event Production Company",
  seoDescription:
    "Meet Hot Beam Productions, a Colorado production company specializing in concert design, corporate AV, stage lighting, laser shows and live video.",
};

const story = (
  project: string,
  title: string,
  linkLabel = "",
  href = "/work/" + project,
) => ({ project, title, linkLabel, href });
const scope = (title: string, description: string) => ({ title, description });

export const pages = {
  "concerts-touring": {
    title: "Concerts & Touring",
    description:
      "Hot Beam provides concert production for artists, promoters and touring crews, from one night in Denver or Boulder to a national tour.",
    imageUrl: "/shows/banners/concerts.webp",
    cta: "Request a proposal",
    heading: "Concert production",
    sections: [
      scope(
        "Show design",
        "We develop the visual direction with the artist and program lighting, lasers and video around the set.",
      ),
      scope(
        "Touring",
        "A tour may play a theatre one night and a festival the next. We adapt the rig and programming to each stage while preserving the look of the show.",
      ),
      scope(
        "Local production",
        "For a tour stop or a one-off concert, we advance the show with the artist and venue. Hot Beam supplies the stage, backline, technical systems and crew, with sound through our audio partner.",
      ),
      scope(
        "Campus concerts",
        "University teams and student organizations bring us in to manage the artist’s technical requirements and produce the concert on campus.",
      ),
    ],
    creditHeading: "Selected concerts",
    featuredRentals: [] as string[],
    credits: [
      story(fisher, "FISHER at Bloomington Speedway"),
      story(oddMob, "Odd Mob at the Fox Theatre in Boulder"),
      story("its-murph-mission-ballroom-lasers", "it’s murph at Mission Ballroom in Denver"),
      story(vail, "Louis the Child at Dobson Arena"),
      story(omnom, "OMNOM at Indiana University"),
    ],
    seoTitle: "Colorado Concert Production & Touring Support",
    seoDescription:
      "Concert production and tour support in Denver, Boulder and nationwide. See our work at Mission Ballroom, the Fox Theatre and Indiana University.",
  },
  "corporate-events": {
    title: "Corporate Event Production",
    description:
      "We produce conferences, product launches, awards shows and private concerts for companies and agencies in Denver, across Colorado and nationwide.",
    imageUrl: "/shows/banners/corporate.webp?v=3",
    cta: "Request a proposal",
    heading: "Corporate AV & show production",
    sections: [
      scope(
        "Conferences & conventions",
        "We design the stage for the people in the room and the cameras covering it. Our crew runs presentations, live video and lighting for keynotes, panels and general sessions.",
      ),
      scope(
        "Product launches & brand activations",
        "We work with your creative team to translate campaign artwork into stage visuals, LED content and custom laser animation for the reveal.",
      ),
      scope(
        "Awards shows & private concerts",
        "A single stage can host an awards presentation and a headline act. We coordinate the artist’s production, soundcheck and changeover around the evening’s program.",
      ),
      scope(
        "Agency & venue partnerships",
        "Our production managers coordinate directly with your agency and the venue’s AV provider, whether we’re running the full event or a single department.",
      ),
    ],
    creditHeading: "Selected corporate work",
    featuredRentals: [] as string[],
    credits: [
      story(crested, "Mountaintop laser projection", "Crested Butte, Colorado"),
      story(fort, "Corporate LED video wall", "Fort Collins, Colorado"),
    ],
    seoTitle: "Corporate Event Production & AV in Denver",
    seoDescription:
      "Corporate AV and event production for Denver conferences, product launches, awards shows and private concerts. Explore Hot Beam’s work in Colorado.",
  },
  festivals: {
    title: "Festival Production",
    description:
      "We design, build and operate festival stages. Our lighting, laser and video teams also work directly with artists on individual festival sets.",
    imageUrl: "/shows/banners/festivals.webp?v=2",
    cta: "Request a proposal",
    heading: "Festival stages & artist support",
    sections: [
      scope(
        "Stage design",
        "We advance the lineup with each artist’s team, designing a shared rig that accommodates visiting designers and touring equipment.",
      ),
      scope(
        "Site production",
        "Hot Beam manages the stage build, rigging, power distribution and technical crews. Our audio partner supplies and operates the sound system.",
      ),
      scope(
        "Changeovers",
        "Our stage crew handles backline changes while operators switch show files and check video feeds. Touring designers can step in at the console for their artist’s set.",
      ),
      scope(
        "Individual artist sets",
        "For a single performance, we integrate a dedicated laser show or lighting package into the festival rig and operate it live.",
      ),
    ],
    creditHeading: "Featured festival",
    featuredRentals: [] as string[],
    credits: [story(foam, "Foam Wonderland Denver")],
    seoTitle: "Music Festival Production & Staging",
    seoDescription:
      "Festival stage design, rigging, lighting, lasers and LED video for promoters and touring artists. Request a proposal for a full stage or an artist’s set.",
  },
  production: {
    title: "Production Services",
    description:
      "Hot Beam brings stage design, technical direction and show operations together for concerts, corporate events and festivals.",
    imageUrl: "/shows/banners/omnom-production.webp",
    cta: "Request a proposal",
    heading: "Full-service event production",
    sections: [
      scope(
        "Production management",
        "Our production managers work with the artist, agency and venue to set the scope, budget and schedule. They stay with the show through rehearsals, performance and load-out.",
      ),
      scope(
        "Staging, rigging & power",
        "Our crews build the stage and install the rigging and power distribution for lighting, video, audio and backline.",
      ),
      scope(
        "Lighting, lasers & video",
        "Our in-house designers and programmers develop the visual direction of the show. Lighting, laser effects and video can follow a timecoded sequence or respond live to the performance.",
      ),
      scope(
        "Audio",
        "Our audio partner supplies the sound system and engineers. Hot Beam manages audio as part of the overall production, including the artist advance and soundcheck.",
      ),
      scope(
        "Crewing & touring",
        "We staff productions in Denver, Boulder, Fort Collins and throughout Colorado. On tour, we coordinate local crews at each stop.",
      ),
    ],
    creditHeading: "Selected productions",
    featuredRentals: [unity, cdj, matrix],
    credits: [
      story(omnom, "OMNOM at Indiana University"),
      story(fisher, "FISHER at Bloomington Speedway"),
      story(crested, "Mountaintop laser projection", "Crested Butte, Colorado"),
      story(vail, "Louis the Child at Dobson Arena"),
    ],
    seoTitle: "Event Production, Staging & Rigging",
    seoDescription:
      "Full-service live event production in Colorado and nationwide. Hot Beam manages stage design, technical direction, equipment and crews for live shows.",
  },
  lasers: {
    title: "Laser Shows & Projection",
    description:
      "We design and operate laser shows for touring artists, festivals and corporate events. Our designers also create original laser animations for large-scale projection.",
    imageUrl: "/shows/banners/laser-design.webp",
    cta: "Request a proposal",
    heading: "Laser design & programming",
    sections: [
      scope(
        "Concerts & festivals",
        "For a tour, we can lock laser cues to the same timecode as lighting and video. For an improvised set, an operator follows the artist live at the console.",
      ),
      scope(
        "Custom laser animation",
        "Our designers turn logos, illustrations and storyboards into animated laser projections set to music.",
      ),
      scope(
        "Show planning",
        "Our Laser Safety Officers work with the venue and production team to review projector positions, beam paths and audience areas for each show.",
      ),
      scope(
        "Laser rentals",
        "Projectors and controllers are available with a Hot Beam operator or as equipment-only rentals for qualified customers. We verify qualifications after your inquiry.",
      ),
    ],
    creditHeading: "Selected laser shows",
    featuredRentals: [unity, "able-archer-20w-rgb-laser-projector-fb4-integrated"],
    credits: [
      story(vail, "Louis the Child at Dobson Arena"),
      story(foam, "Foam Wonderland Denver"),
      story(crested, "Mountaintop laser projection", "Crested Butte, Colorado"),
      story("its-murph-mission-ballroom-lasers", "it’s murph at Mission Ballroom"),
    ],
    seoTitle: "Laser Shows & Custom Projection in Colorado",
    seoDescription:
      "Concert lasers, festival shows and custom laser animation for corporate events in Denver and across Colorado. Explore projects and laser rentals.",
  },
  lighting: {
    title: "Stage Lighting",
    description:
      "Hot Beam designs, programs and operates lighting for touring shows, festivals and corporate stages. We work with complete touring systems and house rigs.",
    imageUrl: "/shows/banners/lighting.webp",
    cta: "Request a proposal",
    heading: "Lighting design & programming",
    sections: [
      scope(
        "Concerts & touring",
        "We build the lighting plot around the artist’s movement, the set and the video design. Our operators can run a programmed show or follow a changing set list live.",
      ),
      scope(
        "Corporate events",
        "A presenter should be as easy to see on camera as in the room. We balance stage lighting against LED screens and cover the full walk from the entrance to the lectern.",
      ),
      scope(
        "Venue lighting",
        "We adapt a touring design to the house rig, adding fixtures where the stage or audience needs more coverage.",
      ),
      scope(
        "Lighting rentals",
        "Choose individual moving lights, washes, strobes and hazers, or have our team assemble a package from your lighting plot.",
      ),
    ],
    creditHeading: "Selected lighting work",
    featuredRentals: [matrix, "artfox-solar-7-moving-zoom-wash"],
    credits: [
      story(oddMob, "Odd Mob at the Fox Theatre"),
      story("gudfella-hanger-new-orleans", "GUDFELLA at The Hangar in New Orleans"),
      story(omnom, "OMNOM at Indiana University"),
    ],
    seoTitle: "Stage Lighting Design & Programming",
    seoDescription:
      "Concert lighting, corporate stage lighting and touring support in Colorado and nationwide. Explore show designs, lighting crews and equipment rentals.",
  },
  video: {
    title: "LED Video Walls & Cameras",
    description:
      "Hot Beam provides LED video walls, live camera production and playback for concert stages, festivals and conferences.",
    imageUrl: "/shows/banners/led.webp",
    cta: "Request a proposal",
    heading: "Live event video",
    sections: [
      scope(
        "LED wall rental & installation",
        "We build modular LED walls to fit the stage and the content. Viewing distance guides the choice of panel, while sightlines determine screen size and placement.",
      ),
      scope(
        "Live cameras & IMAG",
        "Live image magnification puts close-ups of performers, presenters and product demonstrations on the venue screens.",
      ),
      scope(
        "Presentations & playback",
        "Our video team cues presentations, films and sponsor graphics and switches between playback and live cameras.",
      ),
      scope(
        "Concert visuals",
        "An artist’s video may span a single backdrop or several LED surfaces. We map the content to the stage and synchronize playback with lighting and lasers.",
      ),
    ],
    creditHeading: "Selected video work",
    featuredRentals: [videoWall, processor],
    credits: [
      story(fort, "Corporate LED video wall", "Fort Collins, Colorado"),
      story(omnom, "OMNOM at Indiana University"),
    ],
    seoTitle: "LED Video Wall Rentals & Live Cameras",
    seoDescription:
      "Rent an LED video wall for a Colorado conference, concert or festival. Hot Beam provides installation, live cameras, IMAG, presentation switching and playback.",
  },
  "conference-av": {
    title: "Conference AV",
    description:
      "Hot Beam provides audiovisual production for conferences, general sessions and company meetings in Denver and throughout Colorado.",
    imageUrl: "/shows/banners/control.webp",
    cta: "Request a proposal",
    heading: "General sessions & keynotes",
    sections: [
      scope(
        "Stage & screen design",
        "We plan the stage around the room and the format of the session. A product demonstration may need a live close-up, while a keynote needs a clear view of both the speaker and the presentation.",
      ),
      scope(
        "Presenter support",
        "During rehearsal, we run the presentations with your speakers and set the cues for walk-ons, video playback and transitions between sessions.",
      ),
      scope(
        "Show operation",
        "Our production manager leads the crew through the program. Hot Beam runs lighting, cameras and screens, with microphones and the room mix handled by our audio partner.",
      ),
      scope(
        "Working with your venue",
        "Have an agenda or an AV proposal from your venue? Email it to us with your event details. We’ll review what the room includes and where you may need additional equipment or crew.",
      ),
    ],
    creditHeading: "Corporate AV in Colorado",
    featuredRentals: [videoWall, processor],
    credits: [story(fort, "Corporate LED video wall", "Fort Collins, Colorado")],
    seoTitle: "Denver Conference AV & Keynote Production",
    seoDescription:
      "Conference AV in Denver, Boulder and Fort Collins. Request a proposal for general sessions, keynote lighting, presentation screens, live cameras and sound.",
  },
  "college-concerts": {
    title: "College Concert Production",
    description:
      "Hot Beam produces concerts for universities, student organizations and fraternities. We manage the technical production directly with the artist and campus.",
    imageUrl: "/shows/banners/college.webp",
    cta: "Request a proposal",
    heading: "Campus shows",
    sections: [
      scope(
        "Site & stage design",
        "We design stages for campus venues, outdoor courtyards and open grounds, even before the lineup is final.",
      ),
      scope(
        "Artist production",
        "Once the artist is confirmed, we review the technical rider with their team and coordinate backline, lighting and sound with the venue.",
      ),
      scope(
        "Full concert production",
        "Hot Beam supplies the stage, rigging, lighting, lasers, video and crew. Our audio partner provides the sound system and engineers.",
      ),
      scope(
        "Show management",
        "Our production manager directs the build, soundcheck, performance and load-out. Your campus team has one point of contact throughout the show.",
      ),
    ],
    creditHeading: "Campus concerts",
    featuredRentals: [cdj, "pioneer-dj-djm-a9-4-channel-professional-mixer"],
    credits: [
      story(omnom, "OMNOM at Indiana University"),
      story("proppa-sae-boulder", "Proppa at the University of Colorado Boulder"),
      story("gudfella-chi-psi-boulder", "GUDFELLA at Chi Psi"),
    ],
    seoTitle: "College Concert & Campus Event Production",
    seoDescription:
      "Explore college concert production for OMNOM at Indiana University and lighting and lasers for Proppa at the University of Colorado Boulder.",
  },
};

export type ProductionPage = (typeof pages)[keyof typeof pages];
