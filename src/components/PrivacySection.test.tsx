import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { PrivacySection } from './PrivacySection';

describe('PrivacySection', () => {
  it('says the email is read only for the once-a-day check and kept as a 24-hour fingerprint', () => {
    render(<PrivacySection />);
    expect(
      screen.getByText(/We read your verified email from GitHub only to stop the same email claiming twice a day/)
    ).toBeInTheDocument();
    expect(screen.getByText(/a fingerprint of your verified email/)).toHaveTextContent(
      /deleted 24 hours after the claim\. The email itself is read, hashed and dropped\./
    );
  });

  it('names the GitHub email permission, and none for X while X email is off', () => {
    render(<PrivacySection />);
    expect(screen.getByText(/with the user:email permission/)).toBeInTheDocument();
    expect(screen.getByText(/X: your subscription type/)).toHaveTextContent(
      'X: your subscription type, with the users.read and tweet.read permissions. We can\'t post for you.'
    );
  });
});
