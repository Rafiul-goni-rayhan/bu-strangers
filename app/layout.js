import './globals.css';

export const metadata = {
  title: 'BU Stranger — অচেনা কারো সাথে কথা বলো',
  description: 'নাম ছাড়াই র‍্যান্ডম মানুষের সাথে চ্যাট করো',
};

// মোবাইলে কিবোর্ড খুললে পেজ ঠিকমতো ছোট হবে, জুম হবে না
export const viewport = {
  width: 'device-width',
  initialScale: 1,
  maximumScale: 1,
  viewportFit: 'cover',
  interactiveWidget: 'resizes-content',
  themeColor: '#000000',
};

export default function RootLayout({ children }) {
  return (
    <html lang="bn">
      <body>{children}</body>
    </html>
  );
}
