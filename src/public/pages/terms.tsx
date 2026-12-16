import { Link } from 'react-router-dom';
import { LegalArticle, LegalSection } from '../legal';

export default function TermsPage() {
  return (
    <LegalArticle
      eyebrow="Terms of use"
      title={
        <>
          A small app with
          <br />
          <em className="text-primary">plain terms.</em>
        </>
      }
      intro={
        <p>
          These terms cover using Memorisle as it exists today. The short version: use it for your own study, keep the
          account secure, check AI output against your notes, and do not upload material you have no right to use.
        </p>
      }
    >
      <LegalSection title="Using Memorisle">
        <p>
          Memorisle is a study tool that turns notes you provide into practice quizzes and a review schedule. You may use
          it for personal study, and a teacher or tutor may use it to prepare material for their own students, provided
          they have the rights to the content they upload.
        </p>
        <p>
          The current study loop is free to use and does not require a payment method. Optional Pro features are not
          billed today. If paid features are introduced, prices and terms will be shown before you consent.
        </p>
      </LegalSection>

      <LegalSection title="Your account">
        <p>
          Keep your password and email access secure, and do not share an account. You are responsible for activity
          through your account. Tell the project if you believe someone else has access, and change the password or
          delete the account.
        </p>
      </LegalSection>

      <LegalSection title="Your content">
        <p>
          You keep ownership of the notes, documents and images you upload. You give Memorisle permission to store,
          process and display that content only to operate the features you use: extracting text, building islands and
          zones, generating quizzes, and showing your progress back to you.
        </p>
        <p>
          Do not upload material you do not have the right to use, other people's private information, or content that
          is unlawful. Do not use Memorisle to build a public question bank from copyrighted material without
          permission.
        </p>
      </LegalSection>

      <LegalSection title="AI-generated study material">
        <p>
          Handwriting recognition, zone generation and quiz questions are produced with the help of Google Gemini. They
          can be incomplete, misread or simply wrong. The transcript is editable, and you should compare generated
          questions with your source pages before relying on them for an exam.
        </p>
        <p>
          Memorisle is not a substitute for a teacher, a course, or professional advice. It does not guarantee a grade,
          a pass, or that a quiz covers everything in your syllabus.
        </p>
      </LegalSection>

      <LegalSection title="Acceptable use">
        <ul className="list-disc space-y-2 pl-5">
          <li>Do not attempt to access another person's account, files or study data.</li>
          <li>Do not probe, overload or bypass the app's rate limits, storage rules or security controls.</li>
          <li>Do not upload malware, unlawful content, or material that violates someone else's privacy.</li>
          <li>Do not resell access to Memorisle or present it as your own product.</li>
        </ul>
      </LegalSection>

      <LegalSection title="Availability and changes">
        <p>
          Memorisle is an independent project. The app may change, pause or lose a feature while it is being improved.
          It is provided as-is, without a promise of uninterrupted availability. Important changes to these terms will
          be reflected by the date at the top of this page.
        </p>
      </LegalSection>

      <LegalSection title="Ending your use">
        <p>
          You can stop using Memorisle at any time and delete your account from your profile. Access may be limited or
          removed if an account is used to attack the service, infringe someone's rights or break these terms.
        </p>
      </LegalSection>

      <LegalSection title="Liability">
        <p>
          To the extent the law allows, Memorisle is not liable for indirect or consequential loss arising from use of
          the app, including lost study time or exam outcomes. Nothing in these terms removes rights you have under
          mandatory consumer law where you live.
        </p>
      </LegalSection>

      <LegalSection title="Questions">
        <p>
          If a term here is unclear, ask before you rely on it. The project's issue tracker is linked in the footer, and
          the <Link to="/privacy" className="font-semibold text-primary hover:text-accent">privacy policy</Link> explains
          how data is handled.
        </p>
      </LegalSection>
    </LegalArticle>
  );
}
