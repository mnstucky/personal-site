import PasswordGate from "../components/PasswordGate";

export default function CypherLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return <PasswordGate>{children}</PasswordGate>;
}
