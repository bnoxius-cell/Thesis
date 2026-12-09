import PlaceholderPage from "./PlaceholderPage";

// `shell` keeps the signed-in header around it, for an address inside the app.
export default function NotFound({ shell = false }) {
  return (
    <PlaceholderPage
      shell={shell}
      title="Page not found"
      heading="We can't find that page"
      body="The link may be old or mistyped."
    />
  );
}
