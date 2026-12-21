/**
 * ============================================================
 *  PelOS PORTFOLIO CONTENT
 * ============================================================
 *  Everything a visitor reads in PelOS comes from this file.
 *  The terminal (cat, whoami, projects...) and the desktop apps
 *  (About, Files, Projects, Resume, Contact) all read from here.
 * ============================================================
 */

export interface Project {
  slug: string;
  name: string;
  tagline: string;
  description: string;
  tech: string[];
  github?: string;
  demo?: string;
  year: string;
}

export interface Experience {
  role: string;
  company: string;
  period: string;
  points: string[];
}

export interface Education {
  school: string;
  degree: string;
  period: string;
  points?: string[];
}

export interface Social {
  label: string;
  url: string;
  handle: string;
}

export const profile = {
  name: 'Hedrick',
  fullName: 'John Hedrick Molina',
  username: 'guest',
  hostname: 'pelos',
  title: 'Software Developer / IT Support',
  location: 'Metro Manila, Philippines',
  email: 'molina.johnhedrick@gmail.com',
  avatarInitials: 'H',
  summary:
    'Computer Engineering student specializing in Software Architecture & System Design, ' +
    'currently pioneering the IT Department at Starcross Construction Inc. I build web applications, embedded IoT monitoring ' +
    'systems, and machine learning models that replace manual workflows with reliable digital tools.',
  highlights: [
    'Software Developer / IT Support at Starcross Construction Inc., digitizing paper-based office and inventory workflows',
    'B.S. in Computer Engineering at Colegio de Muntinlupa — Government Scholar (CDM-FAGOS)',
    'Built EnerTrack (React + ESP32/PZEM-004T + LSTM Autoencoder with >80% accuracy & F1) and a multi-tenant HRIS',
  ],
  interests: ['Drawing', 'Music', 'Traveling', 'Billiards', 'Anime & Manga'],
};

export const skills: Record<string, string[]> = {
  'Web Development': ['React', 'Node.js', 'TypeScript', 'JavaScript', 'HTML', 'CSS', 'JWT'],
  'Data & AI': ['Machine Learning', 'LSTM Autoencoder', 'SQL', 'SQLite', 'Database Management', 'Google Colab'],
  'Embedded & Hardware': ['Embedded Systems', 'ESP32', 'PZEM-004T', 'Autodesk Fusion'],
  'Tools & Systems': ['VS Code', 'Antigravity', 'Git', 'Vite', 'IT & Network Support'],
};

export const projects: Project[] = [
  {
    slug: 'pelos',
    name: 'PelOS',
    tagline: 'This portfolio - a dual-boot OS in the browser',
    description:
      'A web-based operating system portfolio with a boot sequence, a working shell with a virtual ' +
      'file system, and a GNOME-style desktop with draggable, resizable windows. Built with vanilla ' +
      'TypeScript and Vite, deployed to GitHub Pages with GitHub Actions.',
    tech: ['TypeScript', 'Vite', 'CSS', 'GitHub Actions'],
    github: 'https://github.com/hedrickdocks/hedrickdocks.github.io',
    demo: 'https://hedrickdocks.github.io',
    year: '2026',
  },
  {
    slug: 'enertrack',
    name: 'EnerTrack',
    tagline: 'Energy Monitoring System for Buildings with Anomaly Detection',
    description:
      'Built a React web dashboard to monitor room-level electrical consumption, paired with ESP32 ' +
      'firmware and a PZEM-004T sensor streaming real-time electrical parameters. Trained an LSTM ' +
      'Autoencoder AI model that flags point and collective anomalies with >80% accuracy and F1 score.',
    tech: ['React', 'ESP32', 'PZEM-004T', 'LSTM Autoencoder', 'Machine Learning', 'Google Colab'],
    year: 'Present',
  },
  {
    slug: 'hr-management-system',
    name: 'HR Management System',
    tagline: 'Multi-tenant HRIS with isolated uploads and automated alerts',
    description:
      'Designed and deployed a multi-tenant HRIS (React, Node.js, SQLite) as sole developer with JWT ' +
      'middleware and isolated uploads to secure employee data across companies on one server. Automated ' +
      'certificate, birthday, and loan alerts via a SQLite startup scanner excluding separated staff, ' +
      'reducing manual HR tracking.',
    tech: ['React', 'Node.js', 'SQLite', 'JWT'],
    year: 'Jul. 2026',
  },
  {
    slug: 'cdm-website-enhancement',
    name: 'Dynamic Enhancement of Colegio de Muntinlupa Website',
    tagline: 'Visual redesign, feature expansion, and mobile optimization',
    description:
      'Enhanced the overall visual elements of the Colegio de Muntinlupa website, integrated ' +
      'additional features, and optimized the mobile responsiveness of the site.',
    tech: ['Web Development', 'HTML', 'CSS', 'JavaScript', 'Responsive Design'],
    year: 'May 2024',
  },
];

export const experience: Experience[] = [
  {
    role: 'Software Developer / IT Support',
    company: 'Starcross Construction Inc. (Putatan, Muntinlupa City)',
    period: 'Aug. 2026 – Present',
    points: [
      'Pioneered the company’s IT Department, maintaining office IT equipment and network.',
      'Developing systems such as an Inventory Management System transitioning from paper-based to digitalized processes, providing solutions to facilitate office workflow.',
    ],
  },
  {
    role: 'IT Intern',
    company: 'Starcross Construction Inc. (Putatan, Muntinlupa City)',
    period: 'Jun. 2026 – Jul. 2026',
    points: [
      'Developed an HR Management System as sole developer, successfully deployed within the company to improve HR workflow processes.',
      'Aided in technical aspects within the company office, maintaining IT equipment and resolving network issues.',
    ],
  },
  {
    role: 'Site Watchman',
    company: 'Starcross Construction Inc. (Putatan, Muntinlupa City)',
    period: 'Mar. 2025 – Jun. 2026',
    points: [
      'Directed comprehensive construction site operations by managing the material inventory lifecycle, personnel attendance, enforcing security protocols, and authoring detailed reports on daily work progress and occupational safety compliance.',
    ],
  },
  {
    role: 'Production Operator',
    company: 'Benby Enterprises Inc. (Cupang, Muntinlupa City)',
    period: 'Jun. 2022 – Nov. 2023',
    points: [
      'Performed end-to-end e-commerce tasks by picking orders, securing packages for transit, and palletizing order shipments for dispatch and delivery.',
    ],
  },
];

export const education: Education[] = [
  {
    school: 'Colegio de Muntinlupa (Sucat, Muntinlupa City)',
    degree: 'Bachelor of Science in Computer Engineering',
    period: 'Aug. 2023 – Present',
    points: [
      'Specialized in Software Architecture & System Design; coursework in software design, database management, AI with data analytics, and computer networks.',
      'Government Scholar (CDM-FAGOS)',
    ],
  },
];

export const socials: Social[] = [
  { label: 'GitHub', url: 'https://github.com/hedrickdocks', handle: '@hedrickdocks' },
  { label: 'LinkedIn', url: 'https://www.linkedin.com/in/john-hedrick-molina', handle: 'linkedin.com/in/john-hedrick-molina' },
  { label: 'Email', url: 'mailto:molina.johnhedrick@gmail.com', handle: 'molina.johnhedrick@gmail.com' },
];

export const os = {
  name: 'PelOS',
  version: '1.0 LTS',
  codename: 'Solaris Pelican',
  kernel: '6.8.0-pelos',
  resumeUrl: '/resume.pdf',
};

export const winOs = {
  name: 'WinPel',
  version: '11 Pro (24H2)',
  build: '26100.2605',
  family: 'Windows',
  status: 'Bootable',
};
