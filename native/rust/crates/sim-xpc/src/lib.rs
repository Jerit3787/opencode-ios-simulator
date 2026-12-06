//! Safe wrappers over the XPC objects and private `_4sim` bridge symbols used
//! by the DTUHID simulator transport.
//!
//! All XPC object and connection work is intentionally single-threaded: the
//! wrappers are `!Send` and `!Sync`, matching the helper's one serial worker.

pub mod connection;
pub mod error;
pub mod ffi;
pub mod object;
pub mod symbols;

pub use connection::{XpcConnection, XpcEvent};
pub use error::XpcError;
pub use object::{XpcArray, XpcDictionary, XpcObject, key};
pub use symbols::{DtuhidSymbols, dtuhid_symbols};

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn dictionaries_round_trip_values() {
        let dictionary = XpcObject::dictionary();
        dictionary
            .set_string(c"messageType", "IndigoDigitizerEvent")
            .unwrap();
        dictionary.set_bool(c"isBarrier", false);
        dictionary.set_u64(c"eventType", 1);
        dictionary.set_f64(c"x", 0.25);

        assert_eq!(
            dictionary.get_string(c"messageType").as_deref(),
            Some("IndigoDigitizerEvent")
        );
        assert_eq!(dictionary.get_bool(c"isBarrier"), Some(false));
        assert_eq!(dictionary.get_u64(c"eventType"), Some(1));
        assert!((dictionary.get_f64(c"x").unwrap() - 0.25).abs() < f64::EPSILON);
        assert_eq!(dictionary.type_name(), "dictionary");
    }

    #[test]
    fn nested_dictionaries_and_arrays_are_owned() {
        let parent = XpcObject::dictionary();
        let child = XpcObject::dictionary();
        child.set_f64(c"x", 1.5);
        parent.set_value(c"pointOne", &child);

        let array = XpcObject::array();
        array.append(&child);
        parent.set_value(c"points", &array);

        let stored = parent.get_dictionary(c"pointOne").unwrap();
        assert!((stored.get_f64(c"x").unwrap() - 1.5).abs() < f64::EPSILON);

        let stored_array = parent.get_array(c"points").unwrap();
        assert_eq!(stored_array.count(), 1);
        assert_eq!(stored_array.get(0).unwrap().type_name(), "dictionary");
    }
}
