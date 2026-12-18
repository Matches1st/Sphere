import type {Metadata} from 'next';
import {DM_Sans, IBM_Plex_Mono, Outfit} from 'next/font/google';
import './globals.css';

const outfit = Outfit({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-display',
});

const dmSans = DM_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-sans',
});

const ibmPlexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-mono',
});

export const metadata: Metadata = {
  title: 'Sphere',
  description:
    'A perfectly white sphere with a black outline inside an endless white void.',
  openGraph: {
    title: 'Sphere',
    description:
      'A perfectly white sphere with a black outline inside an endless white void.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Sphere',
    description:
      'A perfectly white sphere with a black outline inside an endless white void.',
  },
};

export default function RootLayout({children}: {children: React.ReactNode}) {
  return (
    <html
      lang="en"
      className={`${outfit.variable} ${dmSans.variable} ${ibmPlexMono.variable}`}
    >
      <body
        className="bg-white text-neutral-950 antialiased selection:bg-neutral-950 selection:text-white"
        suppressHydrationWarning
      >
        {children}
      </body>
    </html>
  );
}
