import { Link } from 'react-router-dom';
import { LegalArticle, LegalSection } from '../legal';

export default function PrivacyPage() {
  return (
    <LegalArticle
      eyebrow="Privacy policy"
      title={
        <>
          Your notes are yours.
          <br />
          Here is what that <em className="text-primary">means.</em>
        </>
      }
      intro={
        <p>
          Memorisle stores the account and study data needed to run the app, keeps uploaded documents in a private
          bucket tied to your account, and sends content to an AI provider only when a feature needs it. There are no
          advertising trackers on this site.
        </p>
      }
      contactHref="mailto:support@memorisle.com"
      contactLabel="support@memorisle.com"
    >
      <LegalSection title="What Memorisle stores">
        <p>
          When you create an account, Supabase Authentication stores your email address and a securely hashed password
          (or, if you sign in with a one-time code, the email address used to send it). Memorisle's database stores your
          display name, study profile, islands, zones, quizzes, review schedule and progress.
        </p>
        <p>
          Uploaded PDFs and photos are stored in a private Supabase Storage bucket under a folder for your user ID. The
          bucket is not public, and access rules limit each signed-in account to its own files.
        </p>
      </LegalSection>

      <LegalSection title="How your documents are processed">
        <p>
          When you upload digital PDF notes, Memorisle can read the text in your browser so the page does not need to be
          sent away just to extract text. Scans, photos and handwritten pages are sent to Google Gemini for OCR and
          structuring. Text is also sent to Gemini when you ask Memorisle to split notes into zones or draft quiz
          questions.
        </p>
        <p>
          In each case the content is sent only to produce the result you asked for. Google's API terms govern that
          processing. Memorisle does not use your uploads to train its own models, and does not sell them.
        </p>
      </LegalSection>

      <LegalSection title="Service providers">
        <ul className="list-disc space-y-2 pl-5">
          <li>
            <strong>Supabase</strong> provides authentication, the database and private file storage.
          </li>
          <li>
            <strong>Cloudflare</strong> serves the website and Workers functions, and may keep standard request logs
            such as IP address, timestamp and path.
          </li>
          <li>
            <strong>Google Gemini</strong> processes page images and text for OCR, zone generation and quiz generation,
            and is only called when one of those features runs.
          </li>
          <li>
            <strong>Your email provider</strong> receives the message when Supabase sends a sign-in code or account
            email.
          </li>
        </ul>
      </LegalSection>

      <LegalSection title="Cookies and local storage">
        <p>
          Memorisle uses browser storage for your Supabase session so you stay signed in, and a service worker so the
          app can load on a flaky connection. These are functional, not advertising. This site does not include
          third-party analytics, advertising pixels or social tracking scripts.
        </p>
      </LegalSection>

      <LegalSection title="How long data is kept">
        <p>
          Account data and uploads stay until you delete them or delete your account. Deleting your account from your
          profile runs a server-side cleanup that removes the files in your storage folder, then removes your study data
          and login. Backup copies held by a service provider may take a short additional period to expire.
        </p>
      </LegalSection>

      <LegalSection title="Deleting your account and files">
        <p>
          Open <Link to="/app" className="font-semibold text-primary hover:text-accent">your profile</Link> and use the
          delete-account action. It removes your uploads and study data together, so the app and the storage bucket do
          not drift apart.
        </p>
        <p>
          If you delete a Supabase user directly from a database console instead, that path does not trigger the app's
          cleanup and can leave files behind. Use the in-app action, or ask for help first.
        </p>
      </LegalSection>

      <LegalSection title="Children and shared devices">
        <p>
          Memorisle is a general study tool, not a service directed at young children. If you are below the age of
          digital consent where you live, use it with a parent, guardian or teacher. On a shared device, sign out when
          you finish so the next person cannot open your map.
        </p>
      </LegalSection>

      <LegalSection title="Changes and contact">
        <p>
          If this policy changes in a way that matters, the date at the top changes with it. Questions, corrections and
          deletion requests can be sent to{' '}
          <a
            href="mailto:support@memorisle.com"
            className="font-semibold text-primary transition-colors hover:text-accent"
          >
            support@memorisle.com
          </a>
          .
        </p>
      </LegalSection>
    </LegalArticle>
  );
}
