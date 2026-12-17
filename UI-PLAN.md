# See Through · UI improvement plan

Help survey authors write questions, check the respondent experience and publish confidently. Give respondents a quiet, readable form. Start with the builder because every change made there affects the public experience.

## Proposed workspace

```
Surveys / Customer feedback / Post-visit survey    Unsaved changes   More ▾  [Publish form]
──────────────────────────────────────────────────────────────────────────────────────────
 Chat   Questions  8             │  Preview                         Desktop  Phone   Reset
                                │
 Added a follow-up to Q4.       │       Post-visit survey
 View Q5     Undo               │       Step 2 of 3
                                │
                                │       4   How was your visit?
                                │           1    2    3   [4]   5
                                │
                                │       5   What could we improve?
 ┌───────────────────────────┐  │           [                                ]
 │ Describe a change…    [↑] │  │
 └───────────────────────────┘  │       Back                           [Continue]
```

Collapse survey navigation while editing. Give the left pane 38% of available width, minimum 360px, and let the preview take the rest. Cap the form at 640px. Switch to a single pane when less than 960px is available. Use Chat, Questions and Preview tabs there, preserving drafts, scroll position and answers. Keep the primary action visible. Put Print / PDF in More.

**Signature interaction** — Select “View Q5” in a change summary to reveal that question in preview. A thin black margin mark identifies the change until focus moves. Match by stable field ID even after reordering. If the current answers hide Q5, explain the condition and offer “Edit question” without changing answers. Keep the mark and author controls out of public forms and PDFs.

## Light theme and components

| Role | Decision |
| --- | --- |
| Surfaces | White #FFFFFF for content, #F7F7F7 around the form, #EEEEEE for selection with a black indicator |
| Text and actions | #111111 headings and primary buttons with white labels, #595959 secondary text, underlined links |
| Boundaries | #E5E5E5 dividers, #858585 input outlines, 2px black focus ring with 2px white gap |
| Feedback | #B42318 errors with text and icon. Use a check and “Saved” for success. Reserve additional colors for meaningful chart distinctions. |
| Type | Manrope 600 for form titles at 28/36px, system sans for controls at 14/20, questions and answers at 16/24, metadata at 13/18. Use tabular figures for counts. |
| Geometry | 4px spacing unit, 8px label gap, 24px question gap, 32px section gap. 8px corners, 40px controls, 44px touch targets. Shadows only on overlays. |

In app/globals.css replace hard-coded sky and slate values with role-based variables. In components/ui.tsx standardize Button, IconButton, Field, Tabs, Menu, Dialog, Drawer, InlineAlert and SaveStatus. Keep native inputs and existing Lucide icons. Use accessible primitives for complex keyboard interactions. Specify hover, pressed, focus, disabled, busy and error states. Remove sparkles, gradients, repeated headings, decorative badges and nested card borders. Use spacing to group questions.

## 1 · Fix interruptions first

Source review of components/editor.tsx and app/globals.css identified the following behaviors. Reproduce them in the browser before changing code.

| Current behavior | Change and acceptance test |
| --- | --- |
| Every fields update resets preview answers and step | Edit a label on step three. Keep compatible answers by ID and remain on that step. Drop invalid choices and move to a valid step only when necessary. Reset explicitly restores defaults. |
| Sending clears the prompt and failures only show an error | Simulate a failed request. Offer Edit and Retry on that message. Preserve any newer text in the composer. Prevent duplicate sends. |
| Suggestions send immediately, clearing typed text | Show relevant examples only in an empty chat with an empty composer. Selecting one fills the input for review. Hide the rating example when no rating exists. |
| AI edits immediately merge into the form | Capture the prior draft, summarize additions, edits and removals, and provide Undo. Require review before deleting fields or replacing options. Never overwrite subsequent manual edits. |
| Only the first rule error appears | List all issues with links that open Questions and focus the relevant rule. Explain why saving is unavailable. |
| Chat has a 380px message minimum and mobile stacks preview below the editor | Test short laptop screens and an open phone keyboard. Size panels to remaining viewport height, scroll content independently and keep the composer reachable. |

## 2 · Finish the editing flow

**Chat.** Replace the repeated Copilot headings and introductory bubble with “What would you like to change?” and two examples. Use plain assistant text and a soft gray user bubble. Grow the composer from one to six lines. Keep Enter to send and Shift+Enter for a newline, guard IME composition and support multiline touch input. Announce progress once. Follow new messages only when already near the bottom, otherwise show “Jump to latest”. If generation is unavailable, explain why and link to Questions.

**Questions.** Group compact rows by step. Show question number, label, type and required state. Expand one row inline for label, help text, type, options, required and logic. Keep Add question and Add step easy to find. Support duplicate, move up/down, move to step and delete with undo. Warn about dependent rules. Show logic in plain language such as “Show when visit rating is below 4”.

**Preview and public form.** Share a step renderer across editor.tsx and public-form.tsx using field-input.tsx. Use the same defaults, branching, validation, progress and confirmation copy. Offer a 390px phone width and full available width, clamped to the container. Label test mode “Answers won’t be saved”. Finish a test without a submission request. On public forms, preserve answers after network errors, prevent double submission, focus the first invalid field, associate errors with controls and provide explicit success and unavailable screens.

**Saving.** Keep Publish form for new forms and Save changes for existing ones. Show unsaved, saving, saved and failed states. Guard navigation with unsaved edits. On version conflict preserve the local draft and offer comparison with the latest version. Explain when edits affect the live link. Add a post-publish panel with Copy link and Open form. Separate draft storage and scheduled publishing would require additional product and backend work and are outside this pass.

## 3 · Complete supporting screens

| Surface | Essential work |
| --- | --- |
| Sign-in and first use | Visible labels, password reveal, actionable errors, focus on first issue. Empty workspace offers Create survey with a short explanation of surveys and forms. |
| Surveys and forms | Searchable list with form name, response count and last change where available. Give each row Edit, Copy link and Responses. Put destructive actions in a menu with a confirmation naming affected data. |
| Create form | Offer Start blank and Describe a form. Preserve the brief on failure and open the generated draft in the builder for review. |
| Responses | Sticky headers, pagination, response detail drawer, CSV export and separate empty and no-match states. Keep wide tables scrollable within their container. |
| Reports and documents | Move the fixed Documents shortcut into navigation. Show report sample size and the existing 60-response limit per form. Keep document save feedback visible on phones. Check PDF page breaks and hide editing controls in print. |

Use existing workspace views where possible. Give main views stable navigation and working browser Back behavior. Include loading, retry, permission and missing-record states wherever applicable.

## Release checks

1. Record before and after screenshots at 360, 390, 768, 1024 and 1440px. Check long titles, 50 questions, long options, empty data, 200% zoom and the mobile keyboard. No page-level horizontal scrolling or hidden actions.
2. Run a keyboard-only workflow from creation through publishing. Verify visible focus, dialog focus return, accessible names, screen reader announcements, reduced motion and WCAG AA contrast.
3. Test a conditional three-step survey end to end. Refine, undo, edit manually, preview both branches, publish, submit once, inspect the response and export. Confirm preview created zero records.
4. Repeat with AI disabled, a failed save, concurrent edits and a failed public submission. Verify recovery without losing input. Run npm run typecheck and npm run build before release.
