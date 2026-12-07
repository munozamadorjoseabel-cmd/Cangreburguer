<?php
// 1. Configuración de cabeceras para que reciba y devuelva JSON
header("Content-Type: application/json; charset=UTF-8");
header("Access-Control-Allow-Origin: *");
header("Access-Control-Allow-Methods: POST, GET");

// 2. Datos de conexión a tu SQL Server (Ajusta esto)
$servidor = "localhost"; // O "localhost\SQLEXPRESS"
$database = "cangreburger";
$username = "root"; // ej. sa
$password = "";

try {
    $dsn = "sqlsrv:Server=$serverName;Database=$database";
    $conn = new PDO($dsn, $username, $password);
    $conn->setAttribute(PDO::ATTR_ERRMODE, PDO::ERRMODE_EXCEPTION);
} catch (PDOException $e) {
    echo json_encode(["error" => "Fallo de conexión: " . $e->getMessage()]);
    exit;
}

// 3. Recibir los datos enviados desde JavaScript (los que antes iban al localStorage)
$input = json_decode(file_get_contents("php://input"), true);

// 4. Si hay datos, los guardamos en SQL Server
if ($input && isset($input['accion'])) {
    
    if ($input['accion'] == 'guardar') {
        $nombre = $input['nombre']; // Ejemplo de dato
        $email = $input['email'];   // Ejemplo de dato
        
        // Consulta SQL para insertar (Ajusta a tu tabla real)
        $sql = "INSERT INTO Usuarios (nombre, email) VALUES (:nombre, :email)";
        $stmt = $conn->prepare($sql);
        
        try {
            $stmt->execute([':nombre' => $nombre, ':email' => $email]);
            echo json_encode(["mensaje" => "Datos guardados en SQL Server exitosamente"]);
        } catch (Exception $e) {
            echo json_encode(["error" => "Error al guardar: " . $e->getMessage()]);
        }
    }
    
    if ($input['accion'] == 'obtener') {
        // Consulta SQL para leer (Ajusta a tu tabla real)
        $stmt = $conn->query("SELECT * FROM Usuarios");
        $usuarios = $stmt->fetchAll(PDO::FETCH_ASSOC);
        echo json_encode($usuarios);
    }
} else {
    echo json_encode(["mensaje" => "API funcionando. Envía datos por POST."]);
}
?>