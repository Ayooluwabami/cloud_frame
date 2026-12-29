ALTER TABLE learning_paths DROP CONSTRAINT learning_paths_path_check;
ALTER TABLE learning_paths ADD CONSTRAINT learning_paths_path_check
 CHECK(path IN ('delivery','operations','access','storage','reliability'));
