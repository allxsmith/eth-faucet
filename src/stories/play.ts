/** Steps shared by stories whose play function walks through a claim. */
import { expect, userEvent, waitFor, within } from 'storybook/test';
import { STORY_ADDRESS } from './fakeFaucet';

type Canvas = ReturnType<typeof within>;

/** Types a recipient into the claim card and presses the claim button. */
export async function submitClaim(canvas: Canvas, recipient = STORY_ADDRESS) {
  const input = await canvas.findByLabelText(/sepolia address or ens name/i);
  // The box opens once the faucet's status says someone is signed in.
  await waitFor(() => expect(input).toBeEnabled());
  await userEvent.type(input, recipient);
  await userEvent.click(canvas.getByRole('button', { name: /send me/i }));
}

/** Opens the ENS form, types a name and asks the wallet to sign. */
export async function signInWithEns(canvas: Canvas, name: string) {
  await userEvent.click(await canvas.findByRole('button', { name: /ens name/i }));
  await userEvent.type(canvas.getByLabelText(/your \.eth name/i), name);
  await userEvent.click(canvas.getByRole('button', { name: /sign with my wallet/i }));
}

/** The element with focus, or null when nothing has it (focus on the page body). */
export function focusedElement(): Element | null {
  return document.activeElement === document.body ? null : document.activeElement;
}
