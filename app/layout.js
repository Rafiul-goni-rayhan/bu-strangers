import './globals.css';

export const metadata = {
  title: 'BU Stranger — অচেনা কারো সাথে কথা বলো',
  description: 'নাম ছাড়াই র‍্যান্ডম মানুষের সাথে চ্যাট করো',
};

export default function RootLayout({ children }) {
  return (
    <html lang="bn">
      <body>{children}</body>
    </html>
  );
}
