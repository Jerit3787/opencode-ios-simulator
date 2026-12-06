/// The event type in an `IndigoDigitizerEvent` payload.
#[derive(Debug, Clone, Copy, PartialEq, Eq)]
#[repr(u64)]
pub enum DigitizerEventType {
    Start = 0,
    Position = 1,
    End = 2,
}

/// Tracks whether a contact is active so repeated `touchDown` calls become
/// `position` events, matching FBSimulatorControl's `DigitizerContactTracker`.
#[derive(Debug, Clone, Copy, Default, PartialEq, Eq)]
pub struct ContactTracker {
    active: bool,
}

impl ContactTracker {
    pub const fn new() -> Self {
        Self { active: false }
    }

    pub const fn is_active(self) -> bool {
        self.active
    }

    /// A down when idle starts a contact; a down while active moves it.
    pub fn begin(&mut self) -> DigitizerEventType {
        if self.active {
            DigitizerEventType::Position
        } else {
            self.active = true;
            DigitizerEventType::Start
        }
    }

    /// Move an active contact. Returns `None` when no contact is active.
    pub fn move_to(&mut self) -> Option<DigitizerEventType> {
        self.active.then_some(DigitizerEventType::Position)
    }

    /// End an active contact. Returns `None` when no contact is active.
    pub fn end(&mut self) -> Option<DigitizerEventType> {
        if self.active {
            self.active = false;
            Some(DigitizerEventType::End)
        } else {
            None
        }
    }

    /// Clear the tracker, reporting whether a contact was lifted.
    pub fn lift(&mut self) -> bool {
        let was_active = self.active;
        self.active = false;
        was_active
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn down_move_up_sequence() {
        let mut tracker = ContactTracker::new();
        assert_eq!(tracker.begin(), DigitizerEventType::Start);
        assert_eq!(tracker.begin(), DigitizerEventType::Position);
        assert_eq!(tracker.move_to(), Some(DigitizerEventType::Position));
        assert_eq!(tracker.end(), Some(DigitizerEventType::End));
        assert_eq!(tracker.end(), None);
        assert!(!tracker.is_active());
    }

    #[test]
    fn lift_reports_and_resets() {
        let mut tracker = ContactTracker::new();
        tracker.begin();
        assert!(tracker.lift());
        assert!(!tracker.is_active());
        assert!(!tracker.lift());
    }

    #[test]
    fn a_new_down_after_up_starts_again() {
        let mut tracker = ContactTracker::new();
        assert_eq!(tracker.begin(), DigitizerEventType::Start);
        assert_eq!(tracker.end(), Some(DigitizerEventType::End));
        assert_eq!(tracker.begin(), DigitizerEventType::Start);
    }
}
