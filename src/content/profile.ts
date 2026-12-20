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
}

export interface Social {
  label: string;
  url: string;
  handle: string;
}

export const profile = {
  name: 'Hedrick',
  fullName: 'Hedrick [Your Last Name]',
  username: 'guest',
  hostname: 'pelos',
  title: 'Software Developer',
  location: 'Your City, Country',
  email: 'hello@example.com',
  avatarInitials: 'H',
  summary:
    'Placeholder bio: I am a developer who enjoys building clean, useful software. ' +
    'I like working across the stack, learning new tools, and turning ideas into products. ' +
    'Replace this text with a short paragraph about yourself.',
  highlights: [
    'Placeholder: 2+ years building web applications',
    'Placeholder: Passionate about Linux, open source and developer tooling',
    'Placeholder: Always learning - currently exploring systems programming',
  ],
  interests: ['Linux', 'Open Source', 'UI Design', 'Coffee'],
};

export const skills: Record<string, string[]> = {
  Languages: ['TypeScript', 'JavaScript', 'Python', 'HTML', 'CSS', 'SQL'],
  Frameworks: ['Node.js', 'React', 'Express', 'Vite'],
  Tools: ['Git', 'Linux', 'Docker', 'VS Code', 'Figma'],
  Concepts: ['REST APIs', 'Responsive Design', 'Testing', 'CI/CD'],
};

export const projects: Project[] = [
  {
    slug: 'pelos',
    name: 'PelOS',
    tagline: 'This portfolio - an Ubuntu-inspired OS in the browser',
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
    slug: 'project-two',
    name: 'Project Two',
    tagline: 'Placeholder - a short one-line pitch',
    description:
      'Placeholder description. Explain the problem, what you built, and the result. ' +
      'Mention anything you are proud of, such as performance gains, users, or interesting challenges.',
    tech: ['React', 'Node.js', 'PostgreSQL'],
    github: 'https://github.com/hedrickdocks',
    year: '2025',
  },
  {
    slug: 'project-three',
    name: 'Project Three',
    tagline: 'Placeholder - another project worth showing',
    description:
      'Placeholder description. Keep it to two or three sentences, then link to the repository ' +
      'or a live demo so visitors can see it in action.',
    tech: ['Python', 'FastAPI', 'Docker'],
    github: 'https://github.com/hedrickdocks',
    year: '2024',
  },
];

export const experience: Experience[] = [
  {
    role: 'Software Developer (Placeholder)',
    company: 'Company Name',
    period: '2024 - Present',
    points: [
      'Placeholder: Built and maintained features used by thousands of users',
      'Placeholder: Improved page load time by 40% through code splitting',
    ],
  },
  {
    role: 'Junior Developer / Intern (Placeholder)',
    company: 'Another Company',
    period: '2023 - 2024',
    points: ['Placeholder: Developed internal tools with TypeScript and Node.js'],
  },
];

export const education: Education[] = [
  {
    school: 'Your University',
    degree: 'B.S. in Computer Science (Placeholder)',
    period: '2019 - 2023',
  },
];

export const socials: Social[] = [
  { label: 'GitHub', url: 'https://github.com/hedrickdocks', handle: '@hedrickdocks' },
  { label: 'LinkedIn', url: 'https://www.linkedin.com/', handle: 'your-linkedin (placeholder)' },
  { label: 'Email', url: 'mailto:hello@example.com', handle: 'hello@example.com' },
];

export const os = {
  name: 'PelOS',
  version: '1.0 LTS',
  codename: 'Placeholder Pelican',
  kernel: '6.8.0-pelos',
  resumeUrl: '/resume.pdf',
};

export const winOs = {
  name: 'WinPel',
  family: 'Windows',
  status: 'Locked',
};
